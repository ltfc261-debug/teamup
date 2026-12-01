import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
    disabledAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
)

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamUpAuthUser', required: true },
  },
  { timestamps: true, versionKey: false },
)

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamUpAuthUser', required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamUpAuthWorkspace', required: true },
    role: { type: String, enum: ['owner', 'admin', 'member'], required: true },
  },
  { timestamps: true, versionKey: false },
)
membershipSchema.index({ userId: 1, workspaceId: 1 }, { unique: true })
membershipSchema.index({ workspaceId: 1, userId: 1 })

const sessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamUpAuthUser', required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
)
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
sessionSchema.index({ userId: 1, expiresAt: 1 })

export const AuthUser = mongoose.models.TeamUpAuthUser
  ?? mongoose.model('TeamUpAuthUser', userSchema, 'authUsers')
export const AuthWorkspace = mongoose.models.TeamUpAuthWorkspace
  ?? mongoose.model('TeamUpAuthWorkspace', workspaceSchema, 'authWorkspaces')
export const AuthMembership = mongoose.models.TeamUpAuthMembership
  ?? mongoose.model('TeamUpAuthMembership', membershipSchema, 'authMemberships')
export const AuthSession = mongoose.models.TeamUpAuthSession
  ?? mongoose.model('TeamUpAuthSession', sessionSchema, 'authSessions')
