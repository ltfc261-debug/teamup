export const sessionCookieName = 'teamup_session'
export const sessionDurationMs = 12 * 60 * 60 * 1000

export function setSessionCookie(response, token, isProduction) {
  const sameSite = isProduction ? 'None' : 'Lax'
  const secure = isProduction ? '; Secure' : ''
  response.setHeader(
    'Set-Cookie',
    `${sessionCookieName}=${token}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${Math.floor(sessionDurationMs / 1000)}${secure}`,
  )
}

export function clearSessionCookie(response, isProduction) {
  const sameSite = isProduction ? 'None' : 'Lax'
  const secure = isProduction ? '; Secure' : ''
  response.setHeader(
    'Set-Cookie',
    `${sessionCookieName}=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0${secure}`,
  )
}
