import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { AuthMembership, AuthSession, AuthUser, AuthWorkspace } from '../models/AuthModels.js'
import { createCsrfToken, createOpaqueToken, hashPassword, hashToken, verifyPassword } from '../security/credentials.js'
import { clearSessionCookie, sessionDurationMs, setSessionCookie } from '../security/sessionCookie.js'
import { requireCsrfToken, requireSession } from '../middleware/authentication.js'

const router = Router()
const dummyPasswordHash = hashPassword(randomBytes(32).toString('base64url'))
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again later.' },
})

router.use((_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store')
  next()
})

router.post('/login', loginLimiter, async (request, response) => {
  const { email, password } = request.body ?? {}
  if (
    typeof email !== 'string'
    || email.length > 254
    || typeof password !== 'string'
    || password.length === 0
    || password.length > 256
  ) {
    return response.status(400).json({ error: 'Enter a valid email address and password.' })
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return response.status(400).json({ error: 'Enter a valid email address and password.' })
  }

  const user = await AuthUser.findOne({ email: normalizedEmail })
    .select('+passwordHash')
    .lean()
  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? await dummyPasswordHash,
  )
  if (!user || user.disabledAt || !passwordMatches) {
    return response.status(401).json({ error: 'Email or password is incorrect.' })
  }

  const workspaces = await getUserWorkspaces(user._id)
  if (workspaces.length === 0) {
    return response.status(403).json({ error: 'This account has no workspace access. Contact your workspace administrator.' })
  }

  const token = createOpaqueToken()
  await AuthSession.create({
    tokenHash: hashToken(token),
    userId: user._id,
    expiresAt: new Date(Date.now() + sessionDurationMs),
  })

  setSessionCookie(response, token, request.app.locals.runtimeConfig.isProduction)
  return response.json({
    user: serializeUser(user),
    workspaces,
    csrfToken: createCsrfToken(token),
  })
})

router.get('/session', requireSession, async (request, response) => {
  const workspaces = await getUserWorkspaces(request.auth.user._id)
  if (workspaces.length === 0) {
    return response.status(403).json({ error: 'This account has no workspace access. Contact your workspace administrator.' })
  }

  response.json({
    user: serializeUser(request.auth.user),
    workspaces,
    csrfToken: createCsrfToken(request.auth.sessionToken),
  })
})

router.post('/logout', requireSession, requireCsrfToken, async (request, response) => {
  await AuthSession.deleteOne({ _id: request.auth.session._id })
  clearSessionCookie(response, request.app.locals.runtimeConfig.isProduction)
  response.status(204).end()
})

async function getUserWorkspaces(userId) {
  const memberships = await AuthMembership.find({ userId }).lean()
  if (memberships.length === 0) return []

  const workspaces = await AuthWorkspace.find({
    _id: { $in: memberships.map((membership) => membership.workspaceId) },
  }).select('_id name').lean()
  const workspaceById = new Map(workspaces.map((workspace) => [workspace._id.toString(), workspace]))

  return memberships.flatMap((membership) => {
    const workspace = workspaceById.get(membership.workspaceId.toString())
    return workspace
      ? [{ id: workspace._id.toString(), name: workspace.name, role: membership.role }]
      : []
  })
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
  }
}

export default router
