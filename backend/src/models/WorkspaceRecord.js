import mongoose from 'mongoose'

const workspaceRecordSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    resource: {
      type: String,
      required: true,
    },
    recordId: {
      type: String,
      required: true,
    },
    idempotencyKey: {
      type: String,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
  { timestamps: true, versionKey: false, minimize: false },
)

workspaceRecordSchema.index({ workspaceId: 1, resource: 1, recordId: 1 }, { unique: true })
workspaceRecordSchema.index({ workspaceId: 1, resource: 1, updatedAt: -1 })
workspaceRecordSchema.index(
  { workspaceId: 1, resource: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { resource: 'payments', idempotencyKey: { $type: 'string' } } },
)
workspaceRecordSchema.index(
  { workspaceId: 1, 'data.invoiceNumber': 1 },
  { unique: true, partialFilterExpression: { resource: 'invoices', 'data.invoiceNumber': { $type: 'string' } } },
)

const collectionByResource = {
  users: 'users',
  workspaces: 'workspaces',
  'workspace-members': 'workspaceMembers',
  'team-members': 'workspaceMembers',
  projects: 'projects',
  tasks: 'tasks',
  clients: 'clients',
  invoices: 'invoices',
  payments: 'transactions',
  expenses: 'transactions',
  'calendar-events': 'calendarEvents',
  documents: 'documents',
  notifications: 'notifications',
  settings: 'workspaceSettings',
  'audit-logs': 'auditLogs',
  'payment-schedules': 'transactions',
}

export function modelForResource(resource) {
  const collection = collectionByResource[resource]
  if (!collection) throw new Error(`Unknown record type: ${resource}`)
  const modelName = `TeamUp_${resource.replace(/[^a-zA-Z0-9]/g, '_')}`
  return mongoose.models[modelName]
    ?? mongoose.model(modelName, workspaceRecordSchema, collection)
}
