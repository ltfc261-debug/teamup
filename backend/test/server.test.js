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

test('private APIs reject unauthenticated requests before accessing workspace data', async (t) => {
  const server = await new Promise((resolve, reject) => {
    const listener = createApp(config).listen(0, '127.0.0.1', () => resolve(listener))
    listener.once('error', reject)
  })
  t.after(() => new Promise((resolve) => server.close(resolve)))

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

test('health endpoint reports unavailable when MongoDB is not connected', async (t) => {
  const server = await new Promise((resolve, reject) => {
    const listener = createApp(config).listen(0, '127.0.0.1', () => resolve(listener))
    listener.once('error', reject)
  })
  t.after(() => new Promise((resolve) => server.close(resolve)))

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`)
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { status: 'unavailable', database: 'disconnected' })
})
