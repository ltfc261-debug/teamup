const configuredApiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
const apiBase = configuredApiBase
  ? `${configuredApiBase.replace(/\/api$/i, '')}/api`
  : '/api'

export type AuthUser = {
  id: string
  email: string
  displayName: string
}

export type WorkspaceAccess = {
  id: string
  name: string
  role: 'owner' | 'admin' | 'member'
}

export type AuthSession = {
  user: AuthUser
  workspaces: WorkspaceAccess[]
  csrfToken: string
}

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let activeWorkspaceId = ''
let csrfToken = ''

export function setApiAuthContext(context: { workspaceId: string; csrfToken: string }) {
  activeWorkspaceId = context.workspaceId
  csrfToken = context.csrfToken
}

export function clearApiAuthContext() {
  activeWorkspaceId = ''
  csrfToken = ''
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options: { workspace?: boolean; csrf?: boolean; notifySessionExpired?: boolean } = {},
): Promise<T> {
  let response: Response
  try {
    const headers = new Headers(init?.headers)
    headers.set('Content-Type', 'application/json')
    if (options.workspace !== false && activeWorkspaceId) {
      headers.set('X-Workspace-Id', activeWorkspaceId)
    }
    const method = (init?.method || 'GET').toUpperCase()
    if (options.csrf !== false && !['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
      headers.set('X-CSRF-Token', csrfToken)
    }
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    })
  } catch {
    throw new Error('Cannot reach the backend. Check that the backend server is running.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    if (response.status === 401 && options.notifySessionExpired !== false) {
      window.dispatchEvent(new Event('teamup:session-expired'))
    }
    throw new ApiError(body?.error || `Backend request failed (${response.status}).`, response.status)
  }
  if (path.startsWith('/records/') && !['GET', 'HEAD'].includes((init?.method || 'GET').toUpperCase())) {
    window.dispatchEvent(new Event('teamup:data-changed'))
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function getAuthSession(): Promise<AuthSession> {
  return request<AuthSession>('/auth/session', undefined, { workspace: false, csrf: false, notifySessionExpired: false })
}

export function signIn(email: string, password: string): Promise<AuthSession> {
  return request<AuthSession>(
    '/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    { workspace: false, csrf: false, notifySessionExpired: false },
  )
}

export function signOut(): Promise<void> {
  return request<void>('/auth/logout', { method: 'POST' }, { workspace: false, notifySessionExpired: false })
}

export function listRecords<T>(resource: string): Promise<T[]> {
  return request<T[]>(`/records/${encodeURIComponent(resource)}`)
}

export function createRecord<T>(resource: string, value: object, options?: { idempotencyKey?: string }): Promise<T> {
  return request<T>(`/records/${encodeURIComponent(resource)}`, {
    method: 'POST',
    body: JSON.stringify(value),
    headers: options?.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : undefined,
  })
}

export function updateRecord<T>(resource: string, id: string, value: object): Promise<T> {
  return request<T>(`/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(value),
  })
}

export function deleteRecord(resource: string, id: string): Promise<void> {
  return request<void>(`/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export type DashboardSummary = {
  projects: number
  activeProjects: number
  completedProjects: number
  tasks: number
  completedTasks: number
  revenue: number
  expenses: number
  profit: number
  outstanding: number
  monthly: DashboardMonth[]
  deadlines: DashboardDeadline[]
  activities: DashboardActivity[]
  notifications: DashboardNotification[]
}

export type DashboardMonth = {
  month: string
  income: number
  expenses: number
}

export type DashboardDeadline = {
  taskId: string
  projectId: string
  project: string
  task: string
  date: string
  days: number
  progress: number
}

export type DashboardActivity = {
  id: string
  resource: string
  recordId: string
  actor: string
  action: string
  target: string
  timestamp: string
}

export type DashboardNotification = {
  id: string
  title?: string
  message?: string
  createdAt?: string
  readAt?: string | null
  isRead?: boolean
  read?: boolean
  resource?: string
  recordId?: string
  targetResource?: string
  targetId?: string
  targetPage?: string
  projectId?: string
  taskId?: string
  clientId?: string
  invoiceId?: string
}

export function getDashboardSummary(): Promise<DashboardSummary> {
  return request<DashboardSummary>('/dashboard/summary')
}
