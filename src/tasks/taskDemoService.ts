import type { BusinessTask, TaskInput } from './taskTypes'

const demoTasks: BusinessTask[] = [
  {
    id: 'task-northstar-homepage',
    title: 'Prepare homepage handoff',
    description: 'Polish the responsive homepage, share the preview with the client, and collect final feedback.',
    projectId: 'prj-northstar',
    assignee: 'Jordan Miller',
    status: 'In Progress',
    priority: 'High',
    startDate: '2026-10-19',
    dueDate: '2026-10-29',
    estimatedHours: 5,
    internalNotes: 'Include the new mobile menu states in the preview.',
    createdAt: '2026-10-17T09:00:00.000Z',
    updatedAt: '2026-10-25T13:00:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-evergreen-qa',
    title: 'Run storefront QA',
    description: 'Check product pages, cart totals, and checkout across supported screen sizes.',
    projectId: 'prj-evergreen',
    assignee: 'Alex Lee',
    status: 'In Review',
    priority: 'Urgent',
    startDate: '2026-10-21',
    dueDate: '2026-10-28',
    estimatedHours: 4,
    createdAt: '2026-10-20T08:30:00.000Z',
    updatedAt: '2026-10-26T14:10:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-morrow-copy',
    title: 'Confirm launch copy',
    description: 'Check final page titles, contact information, and launch announcement with the client.',
    projectId: 'prj-morrow',
    assignee: 'Jordan Miller',
    status: 'To Do',
    priority: 'Medium',
    startDate: '2026-10-26',
    dueDate: '2026-10-27',
    estimatedHours: 1.5,
    createdAt: '2026-10-20T11:00:00.000Z',
    updatedAt: '2026-10-24T09:30:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-fieldnotes-scope',
    title: 'Get revised scope approval',
    description: 'Confirm the revised data access scope and update the project plan.',
    projectId: 'prj-fieldnotes',
    assignee: 'Jordan Miller',
    status: 'Blocked',
    priority: 'High',
    startDate: '2026-10-12',
    dueDate: '2026-10-20',
    estimatedHours: 2,
    internalNotes: 'Blocked while client requirements are being updated.',
    createdAt: '2026-10-10T12:00:00.000Z',
    updatedAt: '2026-10-21T11:00:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-kinfolk-discovery',
    title: 'Prepare discovery workshop',
    description: 'Draft discussion prompts and a project kickoff agenda.',
    projectId: 'prj-kinfolk',
    assignee: 'Alex Lee',
    status: 'To Do',
    priority: 'Medium',
    startDate: '2026-10-27',
    dueDate: '2026-10-30',
    estimatedHours: 2.5,
    createdAt: '2026-10-22T09:15:00.000Z',
    updatedAt: '2026-10-22T09:15:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-sunday-handoff',
    title: 'Send final editor guide',
    description: 'Share the final content editing guide and confirm the client has access.',
    projectId: 'prj-sunday-table',
    assignee: 'Alex Lee',
    status: 'Done',
    priority: 'Low',
    startDate: '2026-05-14',
    dueDate: '2026-05-20',
    estimatedHours: 1,
    createdAt: '2026-05-12T10:00:00.000Z',
    updatedAt: '2026-05-20T15:00:00.000Z',
    completedAt: '2026-05-20T15:00:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-northstar-cms',
    title: 'Review editorial CMS',
    description: 'Walk through the authoring flow and confirm the page preview is clear.',
    projectId: 'prj-northstar',
    assignee: 'Alex Lee',
    status: 'To Do',
    priority: 'Low',
    startDate: '2026-10-24',
    dueDate: '',
    createdAt: '2026-10-23T12:00:00.000Z',
    updatedAt: '2026-10-23T12:00:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-morrow-review',
    title: 'Review final gallery',
    description: 'Check image crops and captions before the client review round.',
    projectId: 'prj-morrow',
    assignee: 'Alex Lee',
    status: 'Done',
    priority: 'Medium',
    startDate: '2026-10-15',
    dueDate: '2026-10-22',
    estimatedHours: 1,
    createdAt: '2026-10-12T10:00:00.000Z',
    updatedAt: '2026-10-22T16:00:00.000Z',
    completedAt: '2026-10-22T16:00:00.000Z',
    archivedAt: null,
  },
  {
    id: 'task-archive-sample',
    title: 'Archive old project assets',
    description: 'Collect the final assets and handoff files.',
    projectId: 'prj-archive-sample',
    assignee: 'Jordan Miller',
    status: 'To Do',
    priority: 'Low',
    startDate: '2026-01-15',
    dueDate: '2026-01-18',
    createdAt: '2026-01-13T10:00:00.000Z',
    updatedAt: '2026-01-13T10:00:00.000Z',
    archivedAt: null,
  },
]

function copyTask(task: BusinessTask): BusinessTask {
  return { ...task }
}

export function listDemoTasks(): BusinessTask[] {
  return demoTasks.map(copyTask)
}

export function createDemoTask(input: TaskInput): BusinessTask {
  const timestamp = new Date().toISOString()
  const task: BusinessTask = {
    ...input,
    id: `task-${crypto.randomUUID()}`,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...(input.status === 'Done' ? { completedAt: timestamp } : {}),
    archivedAt: null,
  }
  demoTasks.unshift(task)
  return copyTask(task)
}

export function updateDemoTask(id: string, input: TaskInput): BusinessTask | undefined {
  const index = demoTasks.findIndex((task) => task.id === id)
  if (index < 0) return undefined

  const previous = demoTasks[index]
  const updated: BusinessTask = {
    ...previous,
    ...input,
    id,
    updatedAt: new Date().toISOString(),
    ...(input.status === 'Done'
      ? { completedAt: previous.completedAt ?? new Date().toISOString() }
      : { completedAt: undefined }),
  }
  demoTasks[index] = updated
  return copyTask(updated)
}

export function updateDemoTaskStatus(id: string, status: BusinessTask['status']): BusinessTask | undefined {
  const index = demoTasks.findIndex((task) => task.id === id)
  if (index < 0) return undefined

  const previous = demoTasks[index]
  const updated: BusinessTask = {
    ...previous,
    status,
    updatedAt: new Date().toISOString(),
    ...(status === 'Done'
      ? { completedAt: previous.completedAt ?? new Date().toISOString() }
      : { completedAt: undefined }),
  }
  demoTasks[index] = updated
  return copyTask(updated)
}

export function archiveDemoTask(id: string): boolean {
  const task = demoTasks.find((item) => item.id === id)
  if (!task || task.archivedAt) return false
  const timestamp = new Date().toISOString()
  task.archivedAt = timestamp
  task.updatedAt = timestamp
  return true
}

export function restoreDemoTask(id: string): boolean {
  const task = demoTasks.find((item) => item.id === id)
  if (!task || !task.archivedAt) return false
  task.archivedAt = null
  task.updatedAt = new Date().toISOString()
  return true
}
