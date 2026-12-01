import mongoose from 'mongoose'
import { AuthMembership, AuthSession, AuthUser } from '../models/AuthModels.js'
import { csrfTokenMatches, hashToken } from '../security/credentials.js'
import { clearSessionCookie, sessionCookieName } from '../security/sessionCookie.js'

function getSessionToken(request) {
  const cookies = request.headers.cookie?.split(';') ?? []
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=')
    if (separator < 0 || cookie.slice(0, separator).trim() !== sessionCookieName) continue
    return cookie.slice(separator + 1).trim()
  }
  return null
}

export async function requireSession(request, response, next) {
  const token = getSessionToken(request)
  if (!token || token.length > 128) {
    clearSessionCookie(response, request.app.locals.runtimeConfig.isProduction)
    return response.status(401).json({ error: 'Authentication is required.' })
  }

  const session = await AuthSession.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  }).lean()
  if (!session) {
    clearSessionCookie(response, request.app.locals.runtimeConfig.isProduction)
    return response.status(401).json({ error: 'Authentication is required.' })
  }

  const user = await AuthUser.findOne({ _id: session.userId, disabledAt: null })
    .select('_id email displayName')
    .lean()
  if (!user) {
    await AuthSession.deleteOne({ _id: session._id })
    clearSessionCookie(response, request.app.locals.runtimeConfig.isProduction)
    return response.status(401).json({ error: 'Authentication is required.' })
  }

  request.auth = { session, sessionToken: token, user }
  next()
}

export async function requireWorkspaceMembership(request, response, next) {
  const workspaceId = request.get('X-Workspace-Id')
  if (!workspaceId || !/^[a-f\d]{24}$/i.test(workspaceId) || !mongoose.Types.ObjectId.isValid(workspaceId)) {
    return response.status(400).json({ error: 'A valid X-Workspace-Id header is required.' })
  }

  const membership = await AuthMembership.findOne({
    userId: request.auth.user._id,
    workspaceId,
  }).lean()
  if (!membership) return response.status(403).json({ error: 'Workspace access denied.' })

  request.workspaceId = new mongoose.Types.ObjectId(workspaceId)
  request.workspaceRole = membership.role
  next()
}

export async function requireCsrfToken(request, response, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next()

  const supplied = request.get('X-CSRF-Token')
  if (!csrfTokenMatches(supplied, request.auth.sessionToken)) {
    return response.status(403).json({ error: 'A valid CSRF token is required.' })
  }
  next()
}
