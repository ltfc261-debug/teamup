import assert from 'node:assert/strict'
import test from 'node:test'
import { loadRuntimeConfig } from '../src/config/runtime.js'
import { createApp } from '../src/server.js'

const config = loadRuntimeConfig({
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017',
  MONGODB_DB_NAME: 'teamup_test',
  CLIENT_ORIGIN: 'http://localhost:5173',
})

function startTestServer(runtimeConfig, t) {
  return new Promise((resolve, reject) => {
    const server = createApp(runtimeConfig).listen(0, '127.0.0.1', () => resolve(server))
    server.once('error', reject)
    t.after(() => new Promise((closeResolve) => server.close(closeResolve)))
  })
}

test('private APIs reject unauthenticated requests before accessing workspace data', async (t) => {
  const server = await startTestServer(config, t)

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const responses = await Promise.all([
    fetch(`${baseUrl}/api/auth/session`),
    fetch(`${baseUrl}/api/records/projects`),
    fetch(`${baseUrl}/api/records/projects`, { method: 'POST', body: '{}' }),
    fetch(`${baseUrl}/api/records/projects/example`, { method: 'PUT', body: '{}' }),
    fetch(`${baseUrl}/api/records/projects/example`, { method: 'DELETE' }),
    fetch(`${baseUrl}/api/dashboard/summary`),
  ])

  assert.deepEqual(responses.map((response) => response.status), [401, 401, 401, 401, 401, 401])
  assert.ok(responses.every((response) => response.headers.get('set-cookie')?.includes('HttpOnly')))
})

test('authentication endpoints are mounted at /api/auth', async (t) => {
  const server = await startTestServer(config, t)
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  const [session, login, logout, missingPrefix] = await Promise.all([
    fetch(`${baseUrl}/api/auth/session`),
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
    fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' }),
    fetch(`${baseUrl}/auth/session`),
  ])

  assert.equal(session.status, 401)
  assert.equal(login.status, 400)
  assert.equal(logout.status, 401)
  assert.equal(missingPrefix.status, 404)
})

test('production CORS allows the deployed Vercel origin and credentials', async (t) => {
  const origin = 'https://teamup-2417oi4i-ltfc261-4709.vercel.app'
  const productionConfig = loadRuntimeConfig({
    NODE_ENV: 'production',
    PORT: '10000',
    MONGODB_URI: 'mongodb+srv://cluster.example.test',
    MONGODB_DB_NAME: 'teamup',
    CLIENT_ORIGIN: origin,
  })
  assert.deepEqual(productionConfig.allowedOrigins, [origin])
  const server = await startTestServer(productionConfig, t)

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const [response, preflight, rejectedOrigin] = await Promise.all([
    fetch(`${baseUrl}/api/health`, {
      headers: { Origin: origin },
    }),
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    }),
    fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://attacker.example' },
    }),
  ])
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/)
  assert.match(preflight.headers.get('access-control-allow-headers'), /Content-Type/i)

  assert.equal(rejectedOrigin.status, 403)
  assert.equal(rejectedOrigin.headers.get('access-control-allow-origin'), null)
})

test('health endpoint reports unavailable when MongoDB is not connected', async (t) => {
  const server = await startTestServer(config, t)

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`)
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { status: 'unavailable', database: 'disconnected' })
})
