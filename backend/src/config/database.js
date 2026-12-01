import mongoose from 'mongoose'

export async function connectDatabase(config) {
  if (!config?.mongoUri || !config?.mongoDbName) {
    throw new Error('Validated MongoDB connection settings are required.')
  }
  await mongoose.connect(config.mongoUri, { dbName: config.mongoDbName })
  console.log(`MongoDB connected to ${config.mongoDbName}.`)
}
