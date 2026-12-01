import assert from 'node:assert/strict'
import test from 'node:test'
import { clearSessionCookie, sessionCookieName, setSessionCookie } from '../src/security/sessionCookie.js'

function captureCookie(action, ...args) {
  const headers = new Map()
  action({ setHeader: (name, value) => headers.set(name.toLowerCase(), value) }, ...args)
  return headers.get('set-cookie')
}

test('production session cookies are HttpOnly, Secure, and scoped to the site', () => {
  const cookie = captureCookie(setSessionCookie, 'opaque-token', true)

  assert.ok(cookie.startsWith(`${sessionCookieName}=opaque-token;`))
  assert.match(cookie, /; HttpOnly;/)
  assert.match(cookie, /; Secure$/)
  assert.match(cookie, /; SameSite=None;/)
  assert.match(cookie, /; Max-Age=43200/)
})

test('logout clears the session cookie with matching production attributes', () => {
  const cookie = captureCookie(clearSessionCookie, true)

  assert.ok(cookie.startsWith(`${sessionCookieName}=;`))
  assert.match(cookie, /; HttpOnly;/)
  assert.match(cookie, /; Secure$/)
  assert.match(cookie, /; SameSite=None;/)
  assert.match(cookie, /; Max-Age=0/)
})
