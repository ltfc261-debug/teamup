export const taskStatuses = ['To Do', 'In Progress', 'In Review', 'Done', 'Blocked'] as const
export const taskPriorities = ['Low', 'Medium', 'High', 'Urgent'] as const
export const taskAssignees = ['Jordan Miller', 'Alex Lee'] as const

export type TaskStatus = (typeof taskStatuses)[number]
export type TaskPriority = (typeof taskPriorities)[number]
export type TaskAssignee = (typeof taskAssignees)[number]

export type BusinessTask = {
  id: string
  title: string
  description: string
  projectId: string
  assignee: TaskAssignee
  status: TaskStatus
  priority: TaskPriority
  startDate: string
  dueDate: string
  estimatedHours?: number
  internalNotes?: string
  createdAt: string
  updatedAt: string
  completedAt?: string
  archivedAt: string | null
}

export type TaskInput = Omit<
  BusinessTask,
  'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'archivedAt'
>

export type TaskSort = 'dueDate' | 'priority' | 'newest' | 'title'
export type TaskDueFilter = 'any' | 'overdue' | 'today' | 'next7' | 'noDueDate'
