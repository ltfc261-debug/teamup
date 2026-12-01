import assert from 'node:assert/strict'
import test from 'node:test'
import { loadRuntimeConfig } from '../src/config/runtime.js'

const validEnvironment = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017',
  MONGODB_DB_NAME: 'teamup',
  CLIENT_ORIGIN: 'http://localhost:5173',
}

test('runtime configuration requires MongoDB settings', () => {
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, MONGODB_URI: '' }),
    /MONGODB_URI is required/,
  )
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, CLIENT_ORIGIN: '' }),
    /CLIENT_ORIGIN is required/,
  )
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, MONGODB_DB_NAME: '' }),
    /MONGODB_DB_NAME is required/,
  )
})

test('runtime configuration fails closed when NODE_ENV or production PORT is missing', () => {
  const { NODE_ENV, ...missingNodeEnv } = validEnvironment
  assert.equal(NODE_ENV, 'test')
  assert.throws(
    () => loadRuntimeConfig(missingNodeEnv),
    /NODE_ENV must be set/,
  )
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, NODE_ENV: 'production' }),
    /PORT is required in production/,
  )
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, NODE_ENV: 'staging' }),
    /NODE_ENV must be set/,
  )
})

test('production configuration requires HTTPS client origins', () => {
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, NODE_ENV: 'production', PORT: '10000' }),
    /CLIENT_ORIGIN must use HTTPS/,
  )
  assert.throws(
    () => loadRuntimeConfig({
      ...validEnvironment,
      CLIENT_ORIGIN: 'https://teamup.example.com/app',
      NODE_ENV: 'production',
      PORT: '10000',
    }),
    /origins without paths/,
  )

  const config = loadRuntimeConfig({
    ...validEnvironment,
    CLIENT_ORIGIN: 'https://teamup.example.com',
    NODE_ENV: 'production',
    PORT: '10000',
  })
  assert.equal(config.isProduction, true)
  assert.equal(config.port, 10000)
  assert.deepEqual(config.allowedOrigins, ['https://teamup.example.com'])
})

test('runtime configuration rejects invalid ports and protocols', () => {
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, PORT: '0' }),
    /PORT must be an integer/,
  )
  assert.throws(
    () => loadRuntimeConfig({ ...validEnvironment, MONGODB_URI: 'https://example.com' }),
    /mongodb or mongodb\+srv protocol/,
  )
})
