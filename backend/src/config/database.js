import mongoose from 'mongoose'

export function getWorkspaceId() {
  const id = process.env.DEFAULT_WORKSPACE_ID
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new Error('DEFAULT_WORKSPACE_ID must be configured as a MongoDB ObjectId.')
  }
  return new mongoose.Types.ObjectId(id)
}

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI

  if (!uri) {
    throw new Error('MONGODB_URI is required to start the backend.')
  }

  getWorkspaceId()
  const dbName = process.env.MONGODB_DB_NAME
  await mongoose.connect(uri, dbName ? { dbName } : {})
  console.log(`MongoDB connected${dbName ? ` to ${dbName}` : ''}.`)
}
