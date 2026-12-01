import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const saltLength = 16
const keyLength = 64
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }

export function createOpaqueToken() {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function createCsrfToken(sessionToken) {
  return createHmac('sha256', sessionToken).update('teamup-csrf-v1').digest('base64url')
}

export function csrfTokenMatches(supplied, sessionToken) {
  if (typeof supplied !== 'string' || typeof sessionToken !== 'string') return false
  const expected = Buffer.from(createCsrfToken(sessionToken))
  const actual = Buffer.from(supplied)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export async function hashPassword(password) {
  const salt = randomBytes(saltLength)
  const derivedKey = await scrypt(password, salt, keyLength, scryptOptions)
  return [
    'scrypt',
    scryptOptions.N,
    scryptOptions.r,
    scryptOptions.p,
    salt.toString('base64url'),
    derivedKey.toString('base64url'),
  ].join('$')
}

export async function verifyPassword(password, encodedHash) {
  if (typeof encodedHash !== 'string') return false
  const [algorithm, n, r, p, saltValue, keyValue, extra] = encodedHash.split('$')
  if (
    algorithm !== 'scrypt'
    || Number(n) !== scryptOptions.N
    || Number(r) !== scryptOptions.r
    || Number(p) !== scryptOptions.p
    || !saltValue
    || !keyValue
    || extra !== undefined
  ) {
    return false
  }

  const salt = Buffer.from(saltValue, 'base64url')
  const expected = Buffer.from(keyValue, 'base64url')
  if (salt.length !== saltLength || expected.length !== keyLength) return false
  const actual = await scrypt(password, salt, keyLength, scryptOptions)
  return timingSafeEqual(actual, expected)
}
