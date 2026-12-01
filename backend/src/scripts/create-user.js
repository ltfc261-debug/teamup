import 'dotenv/config'
import { emitKeypressEvents } from 'node:readline'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import mongoose from 'mongoose'
import { connectDatabase } from '../config/database.js'
import { loadRuntimeConfig } from '../config/runtime.js'
import { AuthMembership, AuthUser, AuthWorkspace } from '../models/AuthModels.js'
import { hashPassword } from '../security/credentials.js'

async function ask(question) {
  const prompt = createInterface({ input: stdin, output: stdout })
  try {
    return (await prompt.question(question)).trim()
  } finally {
    prompt.close()
  }
}

async function askHidden(question) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command from an interactive terminal so the password is not echoed.')
  }
  emitKeypressEvents(stdin)
  stdin.setRawMode(true)
  stdin.resume()
  stdout.write(question)

  return new Promise((resolve, reject) => {
    let value = ''
    const finish = (error) => {
      stdin.removeListener('keypress', onKeypress)
      stdin.setRawMode(false)
      stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    const onKeypress = (character, key) => {
      if (key?.ctrl && key.name === 'c') {
        finish(new Error('Account provisioning cancelled.'))
      } else if (key?.name === 'return' || key?.name === 'enter') {
        finish()
      } else if (key?.name === 'backspace') {
        value = value.slice(0, -1)
      } else if (character && !key?.ctrl && !key?.meta) {
        value += character
      }
    }
    stdin.on('keypress', onKeypress)
  })
}

async function createFirstUser() {
  const config = loadRuntimeConfig()
  await connectDatabase(config)

  const email = (await ask('Account email: ')).toLowerCase()
  const displayName = await ask('Display name: ')
  const existingWorkspaceId = await ask(
    'Workspace ObjectId to join or retain its records, or blank for a new workspace: ',
  )
  const password = await askHidden('Password (minimum 12 characters): ')

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Enter a valid email address.')
  }
  if (!displayName || displayName.length > 120) {
    throw new Error('Display name must contain 1 to 120 characters.')
  }
  if (password.length < 12 || password.length > 128) {
    throw new Error('Password must contain 12 to 128 characters.')
  }
  if (existingWorkspaceId && !mongoose.Types.ObjectId.isValid(existingWorkspaceId)) {
    throw new Error('Existing workspace ID must be a valid MongoDB ObjectId.')
  }
  if (await AuthUser.exists({ email })) {
    throw new Error('An account with that email already exists.')
  }

  const workspaceId = existingWorkspaceId
    ? new mongoose.Types.ObjectId(existingWorkspaceId)
    : new mongoose.Types.ObjectId()
  const existingWorkspace = await AuthWorkspace.findById(workspaceId)
  const workspaceName = existingWorkspace
    ? existingWorkspace.name
    : await ask('Workspace name: ')
  if (!workspaceName || workspaceName.length > 120) {
    throw new Error('Workspace name must contain 1 to 120 characters.')
  }

  let user
  let createdWorkspace
  try {
    user = await AuthUser.create({
      email,
      displayName,
      passwordHash: await hashPassword(password),
    })
    const workspace = existingWorkspace ?? await AuthWorkspace.create({
        _id: workspaceId,
        name: workspaceName,
        createdBy: user._id,
      })
    createdWorkspace = existingWorkspace ? null : workspace
    await AuthMembership.create({
      userId: user._id,
      workspaceId: workspace._id,
      role: existingWorkspace ? 'member' : 'owner',
    })
    console.log(`Created an account with ${existingWorkspace ? 'member' : 'owner'} access to workspace ${workspace._id}.`)
  } catch (error) {
    if (user) await AuthUser.deleteOne({ _id: user._id })
    if (createdWorkspace) await AuthWorkspace.deleteOne({ _id: createdWorkspace._id })
    throw error
  }
}

createFirstUser()
  .catch((error) => {
    console.error('Account provisioning failed:', error instanceof Error ? error.message : 'Unknown error.')
    process.exitCode = 1
  })
  .finally(async () => {
    await mongoose.disconnect()
  })
