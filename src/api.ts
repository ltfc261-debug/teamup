const apiBase = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
    throw new Error('Cannot reach the backend. Check that the backend server is running.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error || `Backend request failed (${response.status}).`)
  }
  if (init?.method && init.method !== 'GET') {
    window.dispatchEvent(new Event('teamup:data-changed'))
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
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
