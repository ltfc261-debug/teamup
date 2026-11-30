import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRecord, deleteRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import { dateInAppTimeZone, formatDate as formatAppDate } from '../utils/formatting'
import {
  taskAssignees,
  taskPriorities,
  taskStatuses,
  type BusinessTask,
  type TaskAssignee,
  type TaskDueFilter,
  type TaskInput,
  type TaskPriority,
  type TaskSort,
  type TaskStatus,
} from './taskTypes'
import type { Project } from '../projects/projectTypes'
import './tasks.css'

type Props = {
  onOpenProject: (projectId: string) => void
  initialTaskId?: string | null
  onInitialTaskOpened?: () => void
}

type TaskFormValues = {
  title: string
  description: string
  projectId: string
  assignee: TaskAssignee
  status: TaskStatus
  priority: TaskPriority
  startDate: string
  dueDate: string
  estimatedHours: string
  internalNotes: string
}

type TaskModal =
  | { kind: 'form'; task?: BusinessTask }
  | { kind: 'archive'; task: BusinessTask }
  | null

const emptyForm: TaskFormValues = {
  title: '',
  description: '',
  projectId: '',
  assignee: 'Jordan Miller',
  status: 'To Do',
  priority: 'Medium',
  startDate: '',
  dueDate: '',
  estimatedHours: '',
  internalNotes: '',
}

const priorityWeight: Record<TaskPriority, number> = {
  Urgent: 0,
  High: 1,
  Medium: 2,
  Low: 3,
}

const statusClass: Record<TaskStatus, string> = {
  'To Do': 'todo',
  'In Progress': 'in-progress',
  'In Review': 'in-review',
  Done: 'done',
  Blocked: 'blocked',
}

function localDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function currentDateString(): string {
  return dateInAppTimeZone()
}

function isTaskOverdue(task: BusinessTask, today = currentDateString()): boolean {
  return task.status !== 'Done' && Boolean(task.dueDate) && task.dueDate < today
}

function formatTaskDate(value: string): string {
  if (!value) return 'No due date'
  return formatAppDate(value, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatTaskTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : formatAppDate(date, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatEffort(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return 'Not estimated'
  return `${value} ${value === 1 ? 'hour' : 'hours'}`
}

function taskFormValues(task?: BusinessTask): TaskFormValues {
  if (!task) return { ...emptyForm }
  return {
    title: task.title,
    description: task.description,
    projectId: task.projectId,
    assignee: task.assignee,
    status: task.status,
    priority: task.priority,
    startDate: task.startDate,
    dueDate: task.dueDate,
    estimatedHours: task.estimatedHours === undefined ? '' : String(task.estimatedHours),
    internalNotes: task.internalNotes ?? '',
  }
}

function validateTaskForm(values: TaskFormValues, projects: Project[], task?: BusinessTask): Record<string, string> {
  const errors: Record<string, string> = {}
  const title = values.title.trim()
  if (!title) errors.title = 'Enter a task title.'
  else if (title.length > 120) errors.title = 'Task title must be 120 characters or fewer.'
  if (!values.projectId) errors.projectId = 'Select a related project.'
  else if (!projects.some((project) => project.id === values.projectId && (!project.archivedAt || project.id === task?.projectId))) {
    errors.projectId = 'Choose an available, active project.'
  }
  if (values.startDate && values.dueDate && values.dueDate < values.startDate) {
    errors.dueDate = 'Due date cannot be earlier than the start date.'
  }
  if (values.estimatedHours.trim()) {
    const hours = Number(values.estimatedHours)
    if (!Number.isFinite(hours) || hours <= 0 || hours > 10000) {
      errors.estimatedHours = 'Estimated effort must be a positive number of hours.'
    }
  }
  return errors
}

function parseTaskForm(values: TaskFormValues): TaskInput {
  const estimatedHours = values.estimatedHours.trim() ? Number(values.estimatedHours) : undefined
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    projectId: values.projectId,
    assignee: values.assignee,
    status: values.status,
    priority: values.priority,
    startDate: values.startDate,
    dueDate: values.dueDate,
    ...(estimatedHours === undefined ? {} : { estimatedHours }),
    ...(values.internalNotes.trim() ? { internalNotes: values.internalNotes.trim() } : {}),
  }
}

function useDialogKeyboard<T extends HTMLElement>(onCancel: () => void) {
  const dialogRef = useRef<T>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]',
      ))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    dialog.addEventListener('keydown', handleKeyDown)
    return () => {
      dialog.removeEventListener('keydown', handleKeyDown)
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [onCancel])

  return dialogRef
}

function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <span className={`task-priority-badge priority-${priority.toLowerCase()}`}><i />{priority}</span>
}

function StatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`task-status-badge status-${statusClass[status]}`}><i />{status}</span>
}

function TaskForm({
  task,
  projects,
  onCancel,
  onSave,
}: {
  task?: BusinessTask
  projects: Project[]
  onCancel: () => void
  onSave: (input: TaskInput) => Promise<boolean>
}) {
  const [values, setValues] = useState(() => taskFormValues(task))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const dialogRef = useDialogKeyboard<HTMLElement>(onCancel)

  const setField = (field: keyof TaskFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setSaveError('')
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    const nextErrors = validateTaskForm(values, projects, task)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(parseTaskForm(values))) {
        setSaveError('This task could not be saved. Please try again.')
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Task save failed.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const field = (
    key: keyof TaskFormValues,
    label: string,
    options: { required?: boolean; type?: string; placeholder?: string } = {},
  ) => (
    <label className="task-field" htmlFor={`task-${key}`}>
      <span>{label}{options.required && <b aria-hidden="true"> *</b>}</span>
      <input
        data-autofocus={key === 'title' ? 'true' : undefined}
        id={`task-${key}`}
        onChange={(event) => setField(key, event.target.value)}
        placeholder={options.placeholder}
        type={options.type ?? 'text'}
        value={values[key]}
        aria-invalid={Boolean(errors[key])}
        aria-describedby={errors[key] ? `task-${key}-error` : undefined}
      />
      {errors[key] && <small className="task-field-error" id={`task-${key}-error`}>{errors[key]}</small>}
    </label>
  )

  const selector = <T extends string>(
    key: keyof TaskFormValues,
    label: string,
    options: readonly T[],
  ) => (
    <label className="task-field" htmlFor={`task-${key}`}>
      <span>{label}</span>
      <select id={`task-${key}`} onChange={(event) => setField(key, event.target.value)} value={values[key]}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  )

  return (
    <div className="task-modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="task-form-title" aria-modal="true" className="task-modal task-form-modal" ref={dialogRef} role="dialog" tabIndex={-1}>
        <header className="task-modal-header">
          <div><p className="task-modal-eyebrow">{task ? 'EDIT TASK' : 'NEW TASK'}</p><h2 id="task-form-title">{task ? 'Edit task' : 'Create a task'}</h2><p>Connect the work to a project and keep your next step clear.</p></div>
          <button aria-label="Close task form" className="task-icon-button" disabled={saving} onClick={onCancel} type="button">×</button>
        </header>
        <form className="task-form" noValidate onSubmit={save}>
          <div className="task-form-body">
            <label className="task-field task-field-wide" htmlFor="task-title">
              <span>Task title<b aria-hidden="true"> *</b></span>
              <input autoFocus data-autofocus="true" id="task-title" maxLength={120} onChange={(event) => setField('title', event.target.value)} placeholder="e.g. Review homepage on mobile" value={values.title} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'task-title-error' : undefined} />
              {errors.title && <small className="task-field-error" id="task-title-error">{errors.title}</small>}
            </label>
            <label className="task-field task-field-wide" htmlFor="task-description">
              <span>Description</span>
              <textarea id="task-description" onChange={(event) => setField('description', event.target.value)} placeholder="Add helpful context for your partner" rows={3} value={values.description} />
            </label>
            <label className="task-field task-field-wide" htmlFor="task-projectId">
              <span>Project<b aria-hidden="true"> *</b></span>
              <select id="task-projectId" onChange={(event) => setField('projectId', event.target.value)} value={values.projectId} aria-invalid={Boolean(errors.projectId)} aria-describedby={errors.projectId ? 'task-projectId-error' : undefined}>
                <option value="">Select a project</option>
                {projects.filter((project) => !project.archivedAt || project.id === task?.projectId).map((project) => <option key={project.id} value={project.id}>{project.name}{project.archivedAt ? ' · Archived' : ` · ${project.clientName}`}</option>)}
              </select>
              {errors.projectId && <small className="task-field-error" id="task-projectId-error">{errors.projectId}</small>}
            </label>
            <div className="task-form-grid">
              {selector('assignee', 'Assigned partner', taskAssignees)}
              {selector('status', 'Status', taskStatuses)}
              {selector('priority', 'Priority', taskPriorities)}
              {field('startDate', 'Start date', { type: 'date' })}
              {field('dueDate', 'Due date', { type: 'date' })}
              {field('estimatedHours', 'Estimated effort (hours)', { type: 'number', placeholder: 'e.g. 2.5' })}
              {errors.dueDate && <small className="task-field-error task-field-wide" id="task-dueDate-error">{errors.dueDate}</small>}
              {errors.estimatedHours && <small className="task-field-error task-field-wide" id="task-estimatedHours-error">{errors.estimatedHours}</small>}
            </div>
            <label className="task-field task-field-wide" htmlFor="task-internalNotes">
              <span>Internal notes</span>
              <textarea id="task-internalNotes" onChange={(event) => setField('internalNotes', event.target.value)} placeholder="Notes shared between partners" rows={2} value={values.internalNotes} />
            </label>
            {saveError && <p className="task-save-error" role="alert">{saveError}</p>}
          </div>
          <footer className="task-modal-footer"><span><b>*</b> Required fields</span><div><button className="task-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="task-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : task ? 'Save changes' : 'Create task'}</button></div></footer>
        </form>
      </section>
    </div>
  )
}

function TaskDetails({
  task,
  project,
  onBack,
  onEdit,
  onArchive,
  onDelete,
  onStatusChange,
  onOpenProject,
}: {
  task: BusinessTask
  project?: Project
  onBack: () => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
  onStatusChange: (status: TaskStatus) => void
  onOpenProject: (projectId: string) => void
}) {
  const overdue = isTaskOverdue(task)
  return (
    <div className="task-details-page">
      <div className="task-back-row"><button className="task-back-button" onClick={onBack}><span aria-hidden="true">←</span> All tasks</button><span className="task-record-id">{task.id}</span></div>
      <section className="task-details-hero">
        <div><div className="task-detail-badges"><StatusBadge status={task.status} /><PriorityBadge priority={task.priority} />{overdue && <span className="task-overdue-badge">Overdue</span>}</div><h1>{task.title}</h1><p>{project ? project.name : 'Project unavailable'} <span>·</span> Assigned to {task.assignee}</p></div>
        <div className="task-detail-actions"><button className="task-secondary-button" onClick={onEdit}>Edit task</button><button className="task-danger-button" onClick={onArchive}>Archive</button><button className="task-danger-button" onClick={onDelete}>Delete permanently</button></div>
      </section>
      <div className="task-details-grid">
        <div className="task-details-main">
          <section className="panel task-detail-panel"><h2>Task details</h2><p className="task-description-detail">{task.description || 'No description added.'}</p><div className="task-detail-info-grid"><TaskInfo label="Status" value={task.status} /><TaskInfo label="Priority" value={task.priority} /><TaskInfo label="Assigned partner" value={task.assignee} /><TaskInfo label="Estimated effort" value={formatEffort(task.estimatedHours)} /><TaskInfo label="Start date" value={formatTaskDate(task.startDate)} /><TaskInfo label="Due date" value={formatTaskDate(task.dueDate)} /></div>{task.internalNotes && <div className="task-internal-notes"><h3>Internal notes</h3><p>{task.internalNotes}</p></div>}</section>
          <section className="panel task-detail-panel task-update-panel"><div><h2>Update workflow</h2><p>Move this task to the next status when it is ready.</p></div><label className="visually-hidden" htmlFor="detail-task-status">Update task status</label><select id="detail-task-status" onChange={(event) => onStatusChange(event.target.value as TaskStatus)} value={task.status}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></section>
        </div>
        <aside className="task-details-aside">
          <section className="panel task-detail-panel"><h2>Related project</h2>{project ? <><p className="task-related-project-name">{project.name}</p><p className="task-related-client">{project.clientName}{project.archivedAt && <span className="task-project-archived">Archived project</span>}</p><div className="task-project-status"><span>Project status</span><strong>{project.status}</strong></div><button className="task-project-link" onClick={() => onOpenProject(project.id)}>Open project details <span aria-hidden="true">→</span></button></> : <p className="task-unavailable">The related project is unavailable. The task record is still accessible.</p>}</section>
          <section className="panel task-detail-panel task-timestamps"><h2>Task history</h2><p>Created {formatTaskTimestamp(task.createdAt)}</p><p>Updated {formatTaskTimestamp(task.updatedAt)}</p>{task.completedAt && <p>Completed {formatTaskTimestamp(task.completedAt)}</p>}</section>
        </aside>
      </div>
      {task.status !== 'Done' && <button className="task-mark-done" onClick={() => onStatusChange('Done')}><span aria-hidden="true">✓</span> Mark as done</button>}
    </div>
  )
}

function TaskInfo({ label, value }: { label: string; value: string }) {
  return <div><small>{label}</small><strong>{value}</strong></div>
}

function TaskCard({
  task,
  projectName,
  onOpen,
  onStatusChange,
  onRestore,
}: {
  task: BusinessTask
  projectName: string
  onOpen: () => void
  onStatusChange: (status: TaskStatus) => void
  onRestore: () => void
}) {
  const overdue = isTaskOverdue(task)
  return (
    <article className="task-card">
      <button className="task-card-title" onClick={onOpen}><span>{task.title}</span><span className="task-card-open-arrow" aria-hidden="true">↗</span></button>
      <p className="task-card-project">{projectName}</p>
      <div className="task-card-badges"><PriorityBadge priority={task.priority} />{overdue && <span className="task-overdue-badge">Overdue</span>}</div>
      <div className="task-card-meta"><span><small>Assignee</small><strong>{task.assignee.split(' ')[0]}</strong></span><span className={overdue ? 'overdue-text' : ''}><small>Due</small><strong>{formatTaskDate(task.dueDate)}</strong></span></div>
      <label className="visually-hidden" htmlFor={`task-status-${task.id}`}>Change status for {task.title}</label>
      {task.archivedAt ? <button className="task-restore-button" onClick={onRestore}>Restore task</button> : <select className={`task-status-select status-${statusClass[task.status]}`} id={`task-status-${task.id}`} onChange={(event) => onStatusChange(event.target.value as TaskStatus)} value={task.status}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select>}
    </article>
  )
}

function WorkflowView({
  tasks,
  projectNames,
  onOpen,
  onStatusChange,
  onRestore,
}: {
  tasks: BusinessTask[]
  projectNames: Map<string, string>
  onOpen: (task: BusinessTask) => void
  onStatusChange: (task: BusinessTask, status: TaskStatus) => void
  onRestore: (task: BusinessTask) => void
}) {
  return (
    <div aria-label="Task workflow by status" className="task-workflow-board">
      {taskStatuses.map((status) => {
        const statusTasks = tasks.filter((task) => task.status === status)
        return (
          <section aria-label={`${status}, ${statusTasks.length} tasks`} className={`task-workflow-column column-${statusClass[status]}`} key={status}>
            <header><span><i />{status}</span><strong>{statusTasks.length}</strong></header>
            <div className="task-workflow-cards">{statusTasks.length ? statusTasks.map((task) => <TaskCard key={task.id} onOpen={() => onOpen(task)} onRestore={() => onRestore(task)} onStatusChange={(nextStatus) => onStatusChange(task, nextStatus)} projectName={projectNames.get(task.projectId) ?? 'Project unavailable'} task={task} />) : <p className="workflow-empty">No tasks here yet.</p>}</div>
          </section>
        )
      })}
    </div>
  )
}

function TaskTable({
  tasks,
  projectNames,
  onOpen,
  onEdit,
  onStatusChange,
  onRestore,
}: {
  tasks: BusinessTask[]
  projectNames: Map<string, string>
  onOpen: (task: BusinessTask) => void
  onEdit: (task: BusinessTask) => void
  onStatusChange: (task: BusinessTask, status: TaskStatus) => void
  onRestore: (task: BusinessTask) => void
}) {
  return (
    <div className="task-table-wrap">
      <table className="task-table">
        <thead><tr><th>Task</th><th>Project</th><th>Assignee</th><th>Priority</th><th>Due date</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
        <tbody>
          {tasks.map((task) => {
            const overdue = isTaskOverdue(task)
            return <tr key={task.id}>
              <td><button className="task-table-title" onClick={() => onOpen(task)}>{task.title}</button><small>{task.description || 'No description added.'}</small></td>
              <td data-label="Project"><span className="task-project-cell">{projectNames.get(task.projectId) ?? 'Project unavailable'}</span></td>
              <td data-label="Assignee"><span className="task-assignee-cell"><i>{task.assignee.split(' ').map((part) => part[0]).join('')}</i>{task.assignee.split(' ')[0]}</span></td>
              <td data-label="Priority"><PriorityBadge priority={task.priority} /></td>
              <td data-label="Due date"><span className={overdue ? 'task-date-cell overdue-text' : 'task-date-cell'}>{overdue && <i aria-hidden="true">!</i>}{formatTaskDate(task.dueDate)}</span></td>
              <td data-label="Status">{task.archivedAt ? <StatusBadge status={task.status} /> : <><label className="visually-hidden" htmlFor={`table-status-${task.id}`}>Change status for {task.title}</label><select className={`task-status-select status-${statusClass[task.status]}`} id={`table-status-${task.id}`} onChange={(event) => onStatusChange(task, event.target.value as TaskStatus)} value={task.status}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></>}</td>
              <td data-label="Actions">{task.archivedAt ? <button aria-label={`Restore ${task.title}`} className="task-edit-button" onClick={() => onRestore(task)}>Restore</button> : <button aria-label={`Edit ${task.title}`} className="task-edit-button" onClick={() => onEdit(task)}>Edit</button>}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

function TaskSummary({ label, value, mark, tone }: { label: string; value: number; mark: ReactNode; tone: string }) {
  return <article className="task-summary-card"><div><span>{label}</span><i className={`task-summary-mark ${tone}`}>{mark}</i></div><strong>{value}</strong></article>
}

export default function TasksPage({ onOpenProject, initialTaskId, onInitialTaskOpened }: Props) {
  const [tasks, setTasks] = useState<BusinessTask[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [projectFilter, setProjectFilter] = useState('All projects')
  const [assigneeFilter, setAssigneeFilter] = useState('All partners')
  const [dueFilter, setDueFilter] = useState<TaskDueFilter>('any')
  const [sort, setSort] = useState<TaskSort>('dueDate')
  const [view, setView] = useState<'list' | 'workflow'>('list')
  const [showArchived, setShowArchived] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [modal, setModal] = useState<TaskModal>(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    Promise.all([listRecords<BusinessTask>('tasks'), listRecords<Project>('projects')])
      .then(([loadedTasks, loadedProjects]) => {
        if (active) {
          setTasks(loadedTasks)
          setProjects(loadedProjects)
        }
      })
      .catch((error: unknown) => { if (active) setNotice(error instanceof Error ? error.message : 'Could not load tasks.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!initialTaskId || loading) return
    const task = tasks.find((item) => item.id === initialTaskId && !item.archivedAt)
    if (task) setSelectedTaskId(task.id)
    onInitialTaskOpened?.()
  }, [initialTaskId, onInitialTaskOpened, tasks, loading])
  const today = currentDateString()
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const selectedTask = tasks.find((task) => task.id === selectedTaskId && !task.archivedAt)
  const projectMap = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects])
  const projectNames = useMemo(
    () => new Map(projects.map((project) => [project.id, project.archivedAt ? `${project.name} · Archived` : project.name])),
    [projects],
  )
  const activeTasks = tasks.filter((task) => !task.archivedAt)

  const filteredTasks = useMemo(() => {
    const visible = tasks.filter((task) => {
      if (Boolean(task.archivedAt) !== showArchived) return false
      const relatedProject = projectMap.get(task.projectId)
      const searchText = `${task.title} ${relatedProject?.name ?? 'project unavailable'} ${relatedProject?.clientName ?? ''} ${task.assignee}`.toLocaleLowerCase()
      if (normalizedQuery && !searchText.includes(normalizedQuery)) return false
      if (statusFilter !== 'All statuses' && task.status !== statusFilter) return false
      if (priorityFilter !== 'All priorities' && task.priority !== priorityFilter) return false
      if (projectFilter !== 'All projects' && task.projectId !== projectFilter) return false
      if (assigneeFilter !== 'All partners' && task.assignee !== assigneeFilter) return false
      if (dueFilter === 'overdue' && !isTaskOverdue(task, today)) return false
      if (dueFilter === 'today' && task.dueDate !== today) return false
      if (dueFilter === 'next7') {
        const lastDate = new Date(`${today}T12:00:00`)
        lastDate.setDate(lastDate.getDate() + 7)
        const lastDateString = localDateString(lastDate)
        if (!task.dueDate || task.dueDate < today || task.dueDate > lastDateString) return false
      }
      if (dueFilter === 'noDueDate' && task.dueDate) return false
      return true
    })

    return visible.sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title)
      if (sort === 'priority') return priorityWeight[a.priority] - priorityWeight[b.priority] || a.title.localeCompare(b.title)
      if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt)
      if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title)
      if (!a.dueDate) return 1
      if (!b.dueDate) return -1
      return a.dueDate.localeCompare(b.dueDate)
    })
  }, [tasks, projectMap, showArchived, normalizedQuery, statusFilter, priorityFilter, projectFilter, assigneeFilter, dueFilter, today, sort])

  const summary = {
    total: activeTasks.length,
    todo: activeTasks.filter((task) => task.status === 'To Do').length,
    inProgress: activeTasks.filter((task) => task.status === 'In Progress').length,
    inReview: activeTasks.filter((task) => task.status === 'In Review').length,
    completed: activeTasks.filter((task) => task.status === 'Done').length,
    overdue: activeTasks.filter((task) => isTaskOverdue(task, today)).length,
  }

  const refreshTasks = async () => setTasks(await listRecords<BusinessTask>('tasks'))
  useWorkspaceDataRefresh(async () => {
    const [loadedTasks, loadedProjects] = await Promise.all([
      listRecords<BusinessTask>('tasks'),
      listRecords<Project>('projects'),
    ])
    setTasks(loadedTasks)
    setProjects(loadedProjects)
  }, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh tasks.'))
  const clearFilters = () => {
    setQuery('')
    setStatusFilter('All statuses')
    setPriorityFilter('All priorities')
    setProjectFilter('All projects')
    setAssigneeFilter('All partners')
    setDueFilter('any')
  }

  const saveTask = async (input: TaskInput): Promise<boolean> => {
    if (modal?.kind !== 'form') return false
    if (modal.task) {
      const updated = await updateRecord<BusinessTask>('tasks', modal.task.id, input)
      setSelectedTaskId(updated.id)
      setNotice('Task changes saved.')
    } else {
      await createRecord<BusinessTask>('tasks', input)
      setNotice('Task created.')
    }
    await refreshTasks()
    setModal(null)
    return true
  }

  const changeStatus = async (task: BusinessTask, status: TaskStatus) => {
    try {
      await updateRecord<BusinessTask>('tasks', task.id, { ...task, status })
      await refreshTasks()
      setNotice(`${task.title} moved to ${status}.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Task update failed.')
    }
  }

  const archiveTask = async () => {
    if (modal?.kind !== 'archive') return
    try {
      await updateRecord<BusinessTask>('tasks', modal.task.id, { ...modal.task, archivedAt: new Date().toISOString() })
      setSelectedTaskId(null)
      await refreshTasks()
      setNotice('Task archived. Restore it from Archived tasks.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Task archive failed.')
    }
    setModal(null)
  }

  const restoreTask = async (task: BusinessTask) => {
    try {
      await updateRecord<BusinessTask>('tasks', task.id, { ...task, archivedAt: null })
      await refreshTasks()
      setNotice('Task restored to the active workflow.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Task restore failed.')
    }
  }

  const removeTask = async (task: BusinessTask) => {
    if (!window.confirm(`Permanently delete "${task.title}"?`)) return
    try {
      await deleteRecord('tasks', task.id)
      setSelectedTaskId(null)
      await refreshTasks()
      setNotice('Task deleted.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Task deletion failed.')
    }
  }

  if (selectedTask) {
    return (
      <div className="page-content tasks-page">
        <div className="tasks-demo-note"><span className="demo-indicator" /> Tasks and project links are loaded from MongoDB.</div>
        {notice && <div className="task-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
        <TaskDetails
          onArchive={() => setModal({ kind: 'archive', task: selectedTask })}
          onBack={() => { setSelectedTaskId(null); setNotice('') }}
          onEdit={() => setModal({ kind: 'form', task: selectedTask })}
          onOpenProject={onOpenProject}
          onDelete={() => void removeTask(selectedTask)}
          onStatusChange={(status) => changeStatus(selectedTask, status)}
          project={projectMap.get(selectedTask.projectId)}
          task={selectedTask}
        />
        {modal?.kind === 'form' && <TaskForm onCancel={() => setModal(null)} onSave={saveTask} projects={projects} task={modal.task} />}
        {modal?.kind === 'archive' && <TaskArchiveConfirmation onCancel={() => setModal(null)} onConfirm={archiveTask} task={modal.task} />}
      </div>
    )
  }

  return (
    <div className="page-content tasks-page">
      <div className="tasks-demo-note"><span className="demo-indicator" /> Tasks and project links are loaded from MongoDB.</div>
      {loading && <div className="task-notice" role="status">Loading tasks…</div>}
      <header className="tasks-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Tasks &amp; Workflow</h1><p className="tasks-subtitle">Keep the next step clear and the work moving together.</p></div>
        <button className="task-primary-button create-task-button" onClick={() => { setNotice(''); setModal({ kind: 'form' }) }}><span aria-hidden="true">＋</span> Create task</button>
      </header>
      {notice && <div className="task-notice" role="status"><span aria-hidden="true">✓</span>{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}

      <section aria-label="Task summary" className="task-summary-grid">
        <TaskSummary label="Total tasks" value={summary.total} tone="blue" mark="▤" />
        <TaskSummary label="To do" value={summary.todo} tone="slate" mark="○" />
        <TaskSummary label="In progress" value={summary.inProgress} tone="blue" mark="↗" />
        <TaskSummary label="In review" value={summary.inReview} tone="purple" mark="◷" />
        <TaskSummary label="Completed" value={summary.completed} tone="green" mark="✓" />
        <TaskSummary label="Overdue" value={summary.overdue} tone="red" mark="!" />
      </section>

      <section aria-label="Tasks" className="panel tasks-list-panel">
        <div className="tasks-list-heading">
          <div><h2>{showArchived ? 'Archived tasks' : 'All tasks'} <span>{filteredTasks.length}</span></h2><p>{showArchived ? 'Archived tasks can be restored to the workflow.' : 'Search, prioritize, and update work across your projects.'}</p></div>
          <div className="task-view-actions">
            <button aria-pressed={view === 'list'} className={`task-view-button${view === 'list' ? ' active' : ''}`} onClick={() => setView('list')}>☷ <span>List</span></button>
            <button aria-pressed={view === 'workflow'} className={`task-view-button${view === 'workflow' ? ' active' : ''}`} onClick={() => setView('workflow')}>▦ <span>Workflow</span></button>
            <button aria-pressed={showArchived} className={`task-archive-toggle${showArchived ? ' selected' : ''}`} onClick={() => { setShowArchived(!showArchived); clearFilters() }}>{showArchived ? 'Active tasks' : 'Archived'}</button>
          </div>
        </div>
        <div className="tasks-toolbar">
          <label className="task-search"><span aria-hidden="true">⌕</span><span className="visually-hidden">Search tasks, projects, or assignees</span><input onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks, projects, or assignees..." value={query} />{query && <button aria-label="Clear task search" onClick={() => setQuery('')} type="button">×</button>}</label>
          <div className="task-filters">
            <label className="visually-hidden" htmlFor="task-filter-status">Filter by status</label><select id="task-filter-status" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}><option>All statuses</option>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select>
            <label className="visually-hidden" htmlFor="task-filter-priority">Filter by priority</label><select id="task-filter-priority" onChange={(event) => setPriorityFilter(event.target.value)} value={priorityFilter}><option>All priorities</option>{taskPriorities.map((priority) => <option key={priority}>{priority}</option>)}</select>
            <label className="visually-hidden" htmlFor="task-filter-project">Filter by project</label><select id="task-filter-project" onChange={(event) => setProjectFilter(event.target.value)} value={projectFilter}><option value="All projects">All projects</option>{projects.filter((project) => !project.archivedAt).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
            <label className="visually-hidden" htmlFor="task-filter-assignee">Filter by assignee</label><select id="task-filter-assignee" onChange={(event) => setAssigneeFilter(event.target.value)} value={assigneeFilter}><option>All partners</option>{taskAssignees.map((assignee) => <option key={assignee}>{assignee}</option>)}</select>
            <label className="visually-hidden" htmlFor="task-filter-due">Filter by due date</label><select id="task-filter-due" onChange={(event) => setDueFilter(event.target.value as TaskDueFilter)} value={dueFilter}><option value="any">Any due date</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="next7">Next 7 days</option><option value="noDueDate">No due date</option></select>
            <label className="visually-hidden" htmlFor="task-sort">Sort tasks</label><select className="task-sort-select" id="task-sort" onChange={(event) => setSort(event.target.value as TaskSort)} value={sort}><option value="dueDate">Due date</option><option value="priority">Priority</option><option value="newest">Newest</option><option value="title">Task title</option></select>
          </div>
        </div>
        {filteredTasks.length ? view === 'list' ? (
          <TaskTable
            onEdit={(task) => setModal({ kind: 'form', task })}
            onOpen={(task) => { setNotice(''); setSelectedTaskId(task.id) }}
            onRestore={restoreTask}
            onStatusChange={changeStatus}
            projectNames={projectNames}
            tasks={filteredTasks}
          />
        ) : (
          <WorkflowView onOpen={(task) => { setNotice(''); setSelectedTaskId(task.id) }} onRestore={restoreTask} onStatusChange={changeStatus} projectNames={projectNames} tasks={filteredTasks} />
        ) : (
          <div className="tasks-empty-state"><span aria-hidden="true">{showArchived ? '↗' : '✓'}</span><h3>{showArchived ? 'No archived tasks' : normalizedQuery || statusFilter !== 'All statuses' || priorityFilter !== 'All priorities' || projectFilter !== 'All projects' || assigneeFilter !== 'All partners' || dueFilter !== 'any' ? 'No tasks found' : 'Your workflow starts here'}</h3><p>{showArchived ? 'Archived tasks will appear here and can be restored.' : normalizedQuery || statusFilter !== 'All statuses' || priorityFilter !== 'All priorities' || projectFilter !== 'All projects' || assigneeFilter !== 'All partners' || dueFilter !== 'any' ? 'Try adjusting your search or filters.' : 'Create a task and connect it to one of your projects.'}</p>{showArchived || normalizedQuery || statusFilter !== 'All statuses' || priorityFilter !== 'All priorities' || projectFilter !== 'All projects' || assigneeFilter !== 'All partners' || dueFilter !== 'any' ? <button className="task-secondary-button" onClick={clearFilters}>Clear filters</button> : <button className="task-primary-button" onClick={() => setModal({ kind: 'form' })}>＋ Create task</button>}</div>
        )}
      </section>
      <footer className="tasks-footer"><span>Tasks reference MongoDB project records.</span><span>Changes persist after refresh.</span></footer>

      {modal?.kind === 'form' && <TaskForm onCancel={() => setModal(null)} onSave={saveTask} projects={projects} task={modal.task} />}
      {modal?.kind === 'archive' && <TaskArchiveConfirmation onCancel={() => setModal(null)} onConfirm={archiveTask} task={modal.task} />}
    </div>
  )
}

function TaskArchiveConfirmation({ task, onCancel, onConfirm }: { task: BusinessTask; onCancel: () => void; onConfirm: () => void }) {
  const dialogRef = useDialogKeyboard<HTMLElement>(onCancel)

  return (
    <div className="task-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="task-archive-title" aria-modal="true" className="task-modal task-archive-dialog" ref={dialogRef} role="dialog" tabIndex={-1}>
        <span className="task-archive-warning" aria-hidden="true">!</span>
        <h2 id="task-archive-title">Archive this task?</h2>
        <p><strong>{task.title}</strong> will be removed from the active workflow. You can restore it later from Archived tasks.</p>
        <div><button data-autofocus="true" className="task-secondary-button" onClick={onCancel}>Cancel</button><button className="task-danger-button" onClick={onConfirm}>Archive task</button></div>
      </section>
    </div>
  )
}
