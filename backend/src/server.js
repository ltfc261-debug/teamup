import 'dotenv/config'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'
import { connectDatabase } from './config/database.js'
import { loadRuntimeConfig } from './config/runtime.js'
import { requireCsrfToken, requireSession, requireWorkspaceMembership } from './middleware/authentication.js'
import authRoutes from './routes/auth.js'
import dashboardRoutes from './routes/dashboard.js'
import recordRoutes from './routes/records.js'

export function createApp(runtimeConfig = loadRuntimeConfig()) {
  const app = express()
  const allowedOrigins = new Set(runtimeConfig.allowedOrigins)
  app.locals.runtimeConfig = runtimeConfig
  app.set('trust proxy', runtimeConfig.isProduction ? 1 : false)

  app.use((request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Referrer-Policy', 'no-referrer')
    const origin = request.get('Origin')
    if (origin && !allowedOrigins.has(origin)) {
      return response.status(403).json({ error: 'Origin is not allowed.' })
    }
    next()
  })

  app.use(cors({
    origin(origin, callback) {
      callback(null, origin && allowedOrigins.has(origin) ? origin : false)
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-CSRF-Token', 'X-Workspace-Id'],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  }))
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_request, response) => {
    const connected = mongoose.connection.readyState === 1
    response.setHeader('Cache-Control', 'no-store')
    response.status(connected ? 200 : 503).json({
      status: connected ? 'ok' : 'unavailable',
      database: connected ? 'connected' : 'disconnected',
    })
  })

  app.use('/api/auth', authRoutes)
  app.use('/api/records', requireSession, requireWorkspaceMembership, requireCsrfToken, recordRoutes)
  app.use('/api/dashboard', requireSession, requireWorkspaceMembership, dashboardRoutes)

  app.use((_request, response) => response.status(404).json({ error: 'Not found.' }))
  app.use((error, _request, response, _next) => {
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500
    console.error('API request failed:', error instanceof Error ? error.name : 'Unknown error')
    response.status(status).json({
      error: status < 500 && error instanceof Error ? error.message : 'Internal server error.',
    })
  })

  return app
}

export async function startServer(env = process.env) {
  const runtimeConfig = loadRuntimeConfig(env)
  await connectDatabase(runtimeConfig)
  const app = createApp(runtimeConfig)
  return app.listen(runtimeConfig.port, '0.0.0.0', () => {
    console.log(`Backend listening on 0.0.0.0:${runtimeConfig.port}.`)
  })
}

const isMain = process.argv[1]
  && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isMain) {
  startServer().catch((error) => {
    const message = error instanceof Error ? error.message : 'Unknown startup error.'
    console.error(
      'Backend startup failed:',
      message.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]'),
    )
    process.exitCode = 1
  })
}
