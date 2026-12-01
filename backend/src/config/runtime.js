export function loadRuntimeConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV?.trim()
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be set to development, test, or production.')
  }
  const isProduction = nodeEnv === 'production'
  const mongoUri = env.MONGODB_URI?.trim()
  const mongoDbName = env.MONGODB_DB_NAME?.trim()
  const clientOriginValue = env.CLIENT_ORIGIN?.trim()

  if (!mongoUri) throw new Error('MONGODB_URI is required.')
  if (!mongoDbName) throw new Error('MONGODB_DB_NAME is required.')
  if (!clientOriginValue) throw new Error('CLIENT_ORIGIN is required.')

  let parsedMongoUri
  try {
    parsedMongoUri = new URL(mongoUri)
  } catch {
    throw new Error('MONGODB_URI must be a valid MongoDB connection URI.')
  }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsedMongoUri.protocol)) {
    throw new Error('MONGODB_URI must use the mongodb or mongodb+srv protocol.')
  }

  if (isProduction && env.PORT === undefined) {
    throw new Error('PORT is required in production.')
  }
  const port = env.PORT === undefined ? 5000 : Number(env.PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }

  const origins = clientOriginValue
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  if (origins.length === 0) throw new Error('CLIENT_ORIGIN must contain at least one origin.')
  for (const origin of origins) {
    let parsedOrigin
    try {
      parsedOrigin = new URL(origin)
    } catch {
      throw new Error('CLIENT_ORIGIN must contain valid origin URLs.')
    }
    if (parsedOrigin.origin !== origin || parsedOrigin.pathname !== '/') {
      throw new Error('CLIENT_ORIGIN entries must be origins without paths or trailing slashes.')
    }
    if (isProduction && parsedOrigin.protocol !== 'https:') {
      throw new Error('CLIENT_ORIGIN must use HTTPS in production.')
    }
  }

  return {
    isProduction,
    port,
    mongoUri,
    mongoDbName,
    allowedOrigins: origins,
  }
}
