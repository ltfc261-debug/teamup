import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'
import { connectDatabase } from './config/database.js'
import dashboardRoutes from './routes/dashboard.js'
import recordRoutes from './routes/records.js'

const app = express()
const port = Number(process.env.PORT) || 5000
const host = process.env.HOST || '127.0.0.1'
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(cors({ origin: allowedOrigins }))
app.use(express.json())

app.get('/api/health', (_request, response) => {
  const connected = mongoose.connection.readyState === 1
  response.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'unavailable',
    database: connected ? 'connected' : 'disconnected',
  })
})

app.use('/api/records', recordRoutes)
app.use('/api/dashboard', (request, response, next) => {
  if (mongoose.connection.readyState !== 1) {
    return response.status(503).json({ error: 'Database is unavailable.' })
  }
  next()
}, dashboardRoutes)

app.use((error, _request, response, _next) => {
  const message = (error instanceof Error ? error.message : String(error))
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]')
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500
  console.error('API request failed:', message)
  response.status(status).json({ error: message || 'Unknown API error.' })
})

try {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Production startup is disabled until authentication and workspace authorization are implemented.')
  }
  await connectDatabase()
  app.listen(port, host, () => {
    console.log(`Backend listening on ${host}:${port}.`)
  })
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(
    'Backend startup failed:',
    message.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]'),
  )
  process.exitCode = 1
}
