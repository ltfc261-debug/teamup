import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import test from 'node:test'
import { loadRuntimeConfig } from '../src/config/runtime.js'
import { AuthMembership, AuthUser, AuthWorkspace } from '../src/models/AuthModels.js'
import { modelForResource } from '../src/models/WorkspaceRecord.js'
import { createApp } from '../src/server.js'
import { hashPassword } from '../src/security/credentials.js'

test('MongoDB authentication and workspace authorization', {
  skip: process.env.RUN_MONGODB_INTEGRATION_TESTS !== '1',
}, async (t) => {
  assert.ok(process.env.MONGODB_URI, 'MONGODB_URI must be configured for integration tests.')
  const databaseName = `teamup_security_test_${randomBytes(8).toString('hex')}`
  const config = loadRuntimeConfig({
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_DB_NAME: databaseName,
    CLIENT_ORIGIN: 'http://localhost:5173',
  })
  await mongoose.connect(config.mongoUri, { dbName: databaseName })

  const server = await new Promise((resolve, reject) => {
    const listener = createApp(config).listen(0, '127.0.0.1', () => resolve(listener))
    listener.once('error', reject)
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) {
      await mongoose.connection.dropDatabase()
    }
    await mongoose.disconnect()
  })

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = (path, {
    method = 'GET',
    body,
    cookie,
    workspaceId,
    csrfToken,
  } = {}) => fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Origin: 'http://localhost:5173',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

  const password = 'secure integration test password'
  const user = await AuthUser.create({
    email: 'owner@example.test',
    displayName: 'Test Owner',
    passwordHash: await hashPassword(password),
  })
  const workspace = await AuthWorkspace.create({
    name: 'Authorized Workspace',
    createdBy: user._id,
  })
  await AuthMembership.create({
    userId: user._id,
    workspaceId: workspace._id,
    role: 'owner',
  })
  const outsider = await AuthUser.create({
    email: 'outsider@example.test',
    displayName: 'Outside User',
    passwordHash: await hashPassword(password),
  })
  const otherWorkspace = await AuthWorkspace.create({
    name: 'Other Workspace',
    createdBy: outsider._id,
  })
  const workspaceId = workspace._id.toString()

  const anonymousResponse = await request('/api/records/projects', { workspaceId })
  assert.equal(anonymousResponse.status, 401)

  const invalidLoginResponse = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'owner@example.test', password: 'wrong password' },
  })
  assert.equal(invalidLoginResponse.status, 401)

  const loginResponse = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'owner@example.test', password },
  })
  assert.equal(loginResponse.status, 200)
  const login = await loginResponse.json()
  assert.deepEqual(Object.keys(login.user).sort(), ['displayName', 'email', 'id'])
  const cookie = loginResponse.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie)
  assert.ok(login.csrfToken)

  const deniedResponse = await request('/api/records/projects', {
    cookie,
    workspaceId: otherWorkspace._id.toString(),
  })
  assert.equal(deniedResponse.status, 403)
  const deniedDashboardResponse = await request('/api/dashboard/summary', {
    cookie,
    workspaceId: otherWorkspace._id.toString(),
  })
  assert.equal(deniedDashboardResponse.status, 403)

  const csrfResponse = await request('/api/records/projects', {
    method: 'POST',
    cookie,
    workspaceId,
    body: { name: 'Missing CSRF token' },
  })
  assert.equal(csrfResponse.status, 403)

  const ownershipResponse = await request('/api/records/projects', {
    method: 'POST',
    cookie,
    workspaceId,
    csrfToken: login.csrfToken,
    body: { name: 'Forged owner', workspaceId: otherWorkspace._id.toString() },
  })
  assert.equal(ownershipResponse.status, 400)

  const Project = modelForResource('projects')
  const otherProjectId = 'projects-outside-workspace'
  await Project.create({
    workspaceId: otherWorkspace._id,
    resource: 'projects',
    recordId: otherProjectId,
    data: { id: otherProjectId, name: 'Private project' },
  })
  const crossWorkspaceResponse = await request(`/api/records/projects/${otherProjectId}`, {
    cookie,
    workspaceId,
  })
  assert.equal(crossWorkspaceResponse.status, 404)
  const deniedCreateResponse = await request('/api/records/projects', {
    method: 'POST',
    cookie,
    workspaceId: otherWorkspace._id.toString(),
    csrfToken: login.csrfToken,
    body: { name: 'Unauthorized project' },
  })
  assert.equal(deniedCreateResponse.status, 403)
  const deniedUpdateResponse = await request(`/api/records/projects/${otherProjectId}`, {
    method: 'PUT',
    cookie,
    workspaceId: otherWorkspace._id.toString(),
    csrfToken: login.csrfToken,
    body: { name: 'Unauthorized update' },
  })
  assert.equal(deniedUpdateResponse.status, 403)
  const deniedDeleteResponse = await request(`/api/records/projects/${otherProjectId}`, {
    method: 'DELETE',
    cookie,
    workspaceId: otherWorkspace._id.toString(),
    csrfToken: login.csrfToken,
  })
  assert.equal(deniedDeleteResponse.status, 403)

  const internalResourceResponse = await request('/api/records/users', {
    cookie,
    workspaceId,
  })
  assert.equal(internalResourceResponse.status, 404)

  const createResponse = await request('/api/records/projects', {
    method: 'POST',
    cookie,
    workspaceId,
    csrfToken: login.csrfToken,
    body: { name: 'Authorized project', status: 'Active', currency: 'INR', budget: 1200 },
  })
  assert.equal(createResponse.status, 201)
  const createdProject = await createResponse.json()
  const persistedProject = await Project.findOne({
    workspaceId: workspace._id,
    resource: 'projects',
    recordId: createdProject.id,
  }).lean()
  assert.equal(persistedProject.data.name, 'Authorized project')
  assert.equal(persistedProject.data.budgetPaise, 120000)
  assert.equal(persistedProject.data.budget, undefined)

  const updateResponse = await request(`/api/records/projects/${createdProject.id}`, {
    method: 'PUT',
    cookie,
    workspaceId,
    csrfToken: login.csrfToken,
    body: { name: 'Updated authorized project', status: 'Active' },
  })
  assert.equal(updateResponse.status, 200)
  const updatedProject = await updateResponse.json()
  assert.equal(updatedProject.name, 'Updated authorized project')

  const deleteResponse = await request(`/api/records/projects/${createdProject.id}`, {
    method: 'DELETE',
    cookie,
    workspaceId,
    csrfToken: login.csrfToken,
  })
  assert.equal(deleteResponse.status, 204)
  assert.equal(await Project.exists({ workspaceId: workspace._id, recordId: createdProject.id }), null)

  const logoutResponse = await request('/api/auth/logout', {
    method: 'POST',
    cookie,
    csrfToken: login.csrfToken,
  })
  assert.equal(logoutResponse.status, 204)
  const expiredSessionResponse = await request('/api/auth/session', { cookie })
  assert.equal(expiredSessionResponse.status, 401)
})
