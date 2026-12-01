import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createOpaqueToken,
  createCsrfToken,
  csrfTokenMatches,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../src/security/credentials.js'

test('passwords are scrypt-hashed and verified without storing plaintext', async () => {
  const password = 'correct horse battery staple'
  const encodedHash = await hashPassword(password)

  assert.notEqual(encodedHash, password)
  assert.match(encodedHash, /^scrypt\$32768\$8\$1\$/)
  assert.equal(await verifyPassword(password, encodedHash), true)
  assert.equal(await verifyPassword('wrong password', encodedHash), false)
  assert.equal(await verifyPassword(password, 'invalid hash'), false)
})

test('opaque session tokens are hashed and CSRF tokens are deterministic and session-bound', () => {
  const token = createOpaqueToken()
  const tokenHash = hashToken(token)
  const csrfToken = createCsrfToken(token)

  assert.notEqual(tokenHash, token)
  assert.equal(csrfTokenMatches(csrfToken, token), true)
  assert.equal(csrfTokenMatches(csrfToken, 'different-session'), false)
  assert.equal(csrfTokenMatches('invalid-token', token), false)
})
