import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createRecord, deleteRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import {
  eventCategories,
  eventReminders,
  eventStatuses,
  type CalendarEntry,
  type CalendarEvent,
  type CalendarEventInput,
  type CalendarView,
  type EventCategory,
  type EventReminder,
  type EventStatus,
} from './calendarTypes'
import { projectPartners, type Project, type ProjectPartner } from '../projects/projectTypes'
import type { BusinessTask } from '../tasks/taskTypes'
import type { Client } from '../clients/clientTypes'
import { scheduleStatus } from '../finance/financeCalculations'
import { paymentScheduleStatuses, type ClientPayment, type PaymentSchedule } from '../finance/financeTypes'
import { dateInAppTimeZone, formatCurrency as formatAppCurrency, formatDate as formatAppDate, formatTime as formatAppTime } from '../utils/formatting'
import './calendar.css'

type Props = {
  onOpenProject: (projectId: string) => void
  onOpenTask: (taskId: string) => void
  onOpenClient?: (clientId: string) => void
}

type EventFormValues = {
  title: string
  description: string
  category: EventCategory
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  allDay: boolean
  relatedProjectId: string
  relatedTaskId: string
  relatedClientId: string
  assignedPartner: ProjectPartner
  status: EventStatus
  reminder: EventReminder
}

type ModalState =
  | { kind: 'details'; event: CalendarEvent }
  | { kind: 'form'; event?: CalendarEvent; initialDate: string }
  | null

const emptyValues = (date: string): EventFormValues => ({
  title: '',
  description: '',
  category: 'Other business event',
  startDate: date,
  startTime: '09:00',
  endDate: date,
  endTime: '10:00',
  allDay: false,
  relatedProjectId: '',
  relatedTaskId: '',
  relatedClientId: '',
  assignedPartner: 'Jordan Miller',
  status: 'Scheduled',
  reminder: 'None',
})

function localDateString(date: Date): string {
  return dateInAppTimeZone(date)
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
  return localDateString(date) === value ? date : null
}

function addDays(date: Date, count: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate() + count, 12)
  return result
}

function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7
}

function formatDate(value: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  const date = parseLocalDate(value)
  return date ? formatAppDate(date, options) : 'Invalid date'
}

function formatTime(value: string): string {
  return formatAppTime(value)
}

function valuesFromEvent(event: CalendarEvent): EventFormValues {
  return {
    title: event.title,
    description: event.description,
    category: event.category,
    startDate: event.startDate,
    startTime: event.startTime,
    endDate: event.endDate,
    endTime: event.endTime,
    allDay: event.allDay,
    relatedProjectId: event.relatedProjectId ?? '',
    relatedTaskId: event.relatedTaskId ?? '',
    relatedClientId: event.relatedClientId ?? '',
    assignedPartner: event.assignedPartner,
    status: event.status,
    reminder: event.reminder,
  }
}

function validate(values: EventFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!values.title.trim()) errors.title = 'Enter an event title.'
  else if (values.title.trim().length > 120) errors.title = 'Title must be 120 characters or fewer.'

  const start = parseLocalDate(values.startDate)
  const end = parseLocalDate(values.endDate)
  if (!start) errors.startDate = 'Enter a valid start date.'
  if (!end) errors.endDate = 'Enter a valid end date.'
  if (start && end && values.endDate < values.startDate) errors.endDate = 'End date cannot be before the start date.'

  if (!values.allDay) {
    const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/
    if (!timePattern.test(values.startTime)) errors.startTime = 'Enter a valid start time.'
    if (!timePattern.test(values.endTime)) errors.endTime = 'Enter a valid end time.'
    if (start && end && values.startDate === values.endDate
      && timePattern.test(values.startTime) && timePattern.test(values.endTime)
      && values.endTime < values.startTime) {
      errors.endTime = 'End time cannot be before the start time.'
    }
  }
  return errors
}

function toInput(values: EventFormValues): CalendarEventInput {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    category: values.category,
    startDate: values.startDate,
    startTime: values.allDay ? '' : values.startTime,
    endDate: values.endDate,
    endTime: values.allDay ? '' : values.endTime,
    allDay: values.allDay,
    ...(values.relatedProjectId ? { relatedProjectId: values.relatedProjectId } : {}),
    ...(values.relatedTaskId ? { relatedTaskId: values.relatedTaskId } : {}),
    ...(values.relatedClientId ? { relatedClientId: values.relatedClientId } : {}),
    assignedPartner: values.assignedPartner,
    status: values.status,
    reminder: values.reminder,
  }
}

function categoryClass(category: EventCategory): string {
  return `category-${eventCategories.indexOf(category)}`
}

function createDeadlineEntries(
  projects: Project[],
  tasks: BusinessTask[],
  schedules: PaymentSchedule[],
  payments: ClientPayment[],
): CalendarEntry[] {
  const projectEntries = projects
    .filter((project) => !project.archivedAt && parseLocalDate(project.deadline))
    .map((project): CalendarEntry => ({
      id: `project-deadline:${project.id}`,
      title: project.name,
      description: `Project deadline · Client: ${project.clientName}`,
      category: 'Project deadline',
      startDate: project.deadline,
      startTime: '',
      endDate: project.deadline,
      endTime: '',
      allDay: true,
      relatedProjectId: project.id,
      assignedPartner: project.assignedPartner,
      status: project.status === 'Completed' ? 'Completed' : 'Scheduled',
      reminder: 'None',
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      source: 'project-deadline',
      sourceId: project.id,
    }))
  const taskEntries = tasks
    .filter((task) => !task.archivedAt && task.dueDate && parseLocalDate(task.dueDate))
    .map((task): CalendarEntry => ({
      id: `task-deadline:${task.id}`,
      title: task.title,
      description: task.description,
      category: 'Task deadline',
      startDate: task.dueDate,
      startTime: '',
      endDate: task.dueDate,
      endTime: '',
      allDay: true,
      relatedProjectId: task.projectId,
      relatedTaskId: task.id,
      assignedPartner: task.assignee,
      status: task.status === 'Done' ? 'Completed' : 'Scheduled',
      reminder: 'None',
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      source: 'task-deadline',
      sourceId: task.id,
    }))
  const paymentEntries = schedules
    .filter((schedule) => parseLocalDate(schedule.dueDate))
    .map((schedule): CalendarEntry => {
      const currentStatus = scheduleStatus(schedule, payments, localDateString(new Date()))
      const project = projects.find((item) => item.id === schedule.projectId)
      return {
        id: `payment-schedule:${schedule.id}`,
        title: `${schedule.kind} · ${project?.name ?? 'Project unavailable'}`,
        description: `Payment due date · ${currentStatus.toLowerCase()} · ${formatAppCurrency(schedule.expectedAmount)}`,
        category: 'Payment due date',
        startDate: schedule.dueDate,
        startTime: '',
        endDate: schedule.dueDate,
        endTime: '',
        allDay: true,
        relatedProjectId: schedule.projectId,
        relatedClientId: schedule.clientId,
        assignedPartner: project?.assignedPartner ?? schedule.recordedBy,
        status: currentStatus,
        reminder: 'None',
        createdAt: schedule.createdAt,
        updatedAt: schedule.updatedAt,
        source: 'payment-schedule',
        sourceId: schedule.id,
      }
    })
  return [...projectEntries, ...taskEntries, ...paymentEntries]
}

function getVisibleDates(date: Date, view: CalendarView): Date[] {
  if (view === 'day') return [date]
  if (view === 'week') {
    const monday = addDays(date, -mondayIndex(date))
    return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
  }
  const firstDay = new Date(date.getFullYear(), date.getMonth(), 1, 12)
  const firstCell = addDays(firstDay, -mondayIndex(firstDay))
  return Array.from({ length: 42 }, (_, index) => addDays(firstCell, index))
}

function isOnDate(event: CalendarEntry, date: string): boolean {
  return event.startDate <= date && event.endDate >= date
}

function eventDateLabel(event: CalendarEntry): string {
  const dateLabel = event.startDate === event.endDate
    ? formatDate(event.startDate, { weekday: 'short', month: 'short', day: 'numeric' })
    : `${formatDate(event.startDate)} – ${formatDate(event.endDate)}`
  return event.allDay || !event.startTime ? `${dateLabel} · All day` : `${dateLabel} · ${formatTime(event.startTime)}`
}

function CalendarEventForm({
  event,
  initialDate,
  projects,
  tasks,
  clients,
  onCancel,
  onSave,
}: {
  event?: CalendarEvent
  initialDate: string
  projects: Project[]
  tasks: BusinessTask[]
  clients: Client[]
  onCancel: () => void
  onSave: (input: CalendarEventInput) => Promise<boolean>
}) {
  const [values, setValues] = useState(() => event ? valuesFromEvent(event) : emptyValues(initialDate))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const setField = (field: keyof EventFormValues, value: string | boolean) => {
    setValues((current) => {
      const next = { ...current, [field]: value }
      if (field === 'relatedTaskId' && typeof value === 'string') {
        const task = tasks.find((item) => item.id === value)
        const project = task && projects.find((item) => item.id === task.projectId)
        if (project) {
          next.relatedProjectId = project.id
          next.relatedClientId = clients.find((client) => client.linkedProjectIds.includes(project.id))?.id ?? ''
        }
      }
      if (field === 'relatedProjectId' && typeof value === 'string') {
        const project = projects.find((item) => item.id === value)
        if (project) next.relatedClientId = clients.find((client) => client.linkedProjectIds.includes(project.id))?.id ?? ''
      }
      return next
    })
    setErrors((current) => ({ ...current, [field]: '' }))
    setSaveError('')
  }

  const submit = async (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault()
    if (savingRef.current) return
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await onSave(toInput(values))
      if (!saved) setSaveError('This event could not be saved. Please try again.')
    } catch (cause: unknown) {
      setSaveError(cause instanceof Error ? cause.message : 'This event could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const fieldError = (name: keyof EventFormValues) => errors[name] && <small className="calendar-field-error" role="alert">{errors[name]}</small>

  return (
    <div className="calendar-modal-backdrop" onMouseDown={(eventMouse) => { if (!saving && eventMouse.target === eventMouse.currentTarget) onCancel() }}>
      <section aria-labelledby="calendar-form-title" aria-modal="true" className="calendar-modal" role="dialog">
        <header className="calendar-modal-header">
          <div><p className="eyebrow">CALENDAR EVENT</p><h2 id="calendar-form-title">{event ? 'Edit event' : 'Add event'}</h2></div>
          <button aria-label="Close event form" className="calendar-close-button" disabled={saving} onClick={onCancel} type="button">×</button>
        </header>
        <form className="calendar-event-form" onSubmit={submit} noValidate>
          <label className="calendar-field calendar-field-wide" htmlFor="event-title">
            <span>Title <b aria-hidden="true">*</b></span>
            <input autoFocus id="event-title" maxLength={120} onChange={(e) => setField('title', e.target.value)} value={values.title} aria-invalid={Boolean(errors.title)} />
            {fieldError('title')}
          </label>
          <label className="calendar-field" htmlFor="event-category"><span>Category</span><select id="event-category" onChange={(e) => setField('category', e.target.value)} value={values.category}>{eventCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-status"><span>Status</span><select id="event-status" onChange={(e) => setField('status', e.target.value)} value={values.status}>{eventStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-start-date"><span>Start date</span><input id="event-start-date" onChange={(e) => setField('startDate', e.target.value)} type="date" value={values.startDate} aria-invalid={Boolean(errors.startDate)} />{fieldError('startDate')}</label>
          <label className="calendar-field" htmlFor="event-end-date"><span>End date</span><input id="event-end-date" onChange={(e) => setField('endDate', e.target.value)} type="date" value={values.endDate} aria-invalid={Boolean(errors.endDate)} />{fieldError('endDate')}</label>
          <label className="calendar-all-day calendar-field-wide"><input checked={values.allDay} onChange={(e) => setField('allDay', e.target.checked)} type="checkbox" /> All-day event</label>
          {!values.allDay && <>
            <label className="calendar-field" htmlFor="event-start-time"><span>Start time</span><input id="event-start-time" onChange={(e) => setField('startTime', e.target.value)} type="time" value={values.startTime} aria-invalid={Boolean(errors.startTime)} />{fieldError('startTime')}</label>
            <label className="calendar-field" htmlFor="event-end-time"><span>End time</span><input id="event-end-time" onChange={(e) => setField('endTime', e.target.value)} type="time" value={values.endTime} aria-invalid={Boolean(errors.endTime)} />{fieldError('endTime')}</label>
          </>}
          <label className="calendar-field calendar-field-wide" htmlFor="event-description"><span>Description</span><textarea id="event-description" onChange={(e) => setField('description', e.target.value)} rows={3} value={values.description} /></label>
          <label className="calendar-field" htmlFor="event-project"><span>Related project</span><select id="event-project" onChange={(e) => setField('relatedProjectId', e.target.value)} value={values.relatedProjectId}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-task"><span>Related task</span><select id="event-task" onChange={(e) => setField('relatedTaskId', e.target.value)} value={values.relatedTaskId}><option value="">No task</option>{tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-client"><span>Related client</span><select id="event-client" onChange={(e) => setField('relatedClientId', e.target.value)} value={values.relatedClientId}><option value="">No client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.contactName}{client.companyName && client.companyName !== client.contactName ? ` · ${client.companyName}` : ''}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-partner"><span>Assigned partner</span><select id="event-partner" onChange={(e) => setField('assignedPartner', e.target.value)} value={values.assignedPartner}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
          <label className="calendar-field" htmlFor="event-reminder"><span>Reminder</span><select id="event-reminder" onChange={(e) => setField('reminder', e.target.value)} value={values.reminder}>{eventReminders.map((reminder) => <option key={reminder}>{reminder}</option>)}</select></label>
          <p className="calendar-reminder-note calendar-field-wide">Reminder settings are saved with this demo event; delivery is not enabled.</p>
          {saveError && <p className="calendar-save-error calendar-field-wide" role="alert">{saveError}</p>}
          <footer className="calendar-form-actions calendar-field-wide"><button className="calendar-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="calendar-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : event ? 'Save changes' : 'Create event'}</button></footer>
        </form>
      </section>
    </div>
  )
}

export default function CalendarPage({ onOpenProject, onOpenTask, onOpenClient }: Props) {
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<BusinessTask[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [schedules, setSchedules] = useState<PaymentSchedule[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [selectedDate, setSelectedDate] = useState(() => localDateString(new Date()))
  const [view, setView] = useState<CalendarView>('month')
  const [categoryFilter, setCategoryFilter] = useState('All categories')
  const [projectFilter, setProjectFilter] = useState('All projects')
  const [partnerFilter, setPartnerFilter] = useState('All partners')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [modal, setModal] = useState<ModalState>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    Promise.all([
      listRecords<Project>('projects'),
      listRecords<BusinessTask>('tasks'),
      listRecords<Client>('clients'),
      listRecords<CalendarEvent>('calendar-events'),
      listRecords<PaymentSchedule>('payment-schedules'),
      listRecords<ClientPayment>('payments'),
    ])
      .then(([loadedProjects, loadedTasks, loadedClients, loadedEvents, loadedSchedules, loadedPayments]) => {
        if (!active) return
        setProjects(loadedProjects)
        setTasks(loadedTasks)
        setClients(loadedClients)
        setEvents(loadedEvents)
        setSchedules(loadedSchedules)
        setPayments(loadedPayments)
      })
      .catch((cause: unknown) => { if (active) setNotice(cause instanceof Error ? cause.message : 'Could not load calendar records.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useWorkspaceDataRefresh(async () => {
    const [loadedProjects, loadedTasks, loadedClients, loadedEvents, loadedSchedules, loadedPayments] = await Promise.all([
      listRecords<Project>('projects'),
      listRecords<BusinessTask>('tasks'),
      listRecords<Client>('clients'),
      listRecords<CalendarEvent>('calendar-events'),
      listRecords<PaymentSchedule>('payment-schedules'),
      listRecords<ClientPayment>('payments'),
    ])
    setProjects(loadedProjects)
    setTasks(loadedTasks)
    setClients(loadedClients)
    setEvents(loadedEvents)
    setSchedules(loadedSchedules)
    setPayments(loadedPayments)
  }, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh calendar records.'))
  const selectedDateObject = parseLocalDate(selectedDate) ?? new Date()
  const entries = useMemo<CalendarEntry[]>(() => [
    ...events.map((event) => ({ ...event, source: 'event' as const, sourceId: event.id })),
    ...createDeadlineEntries(projects, tasks, schedules, payments),
  ], [events, projects, tasks, schedules, payments])
  const filteredEntries = useMemo(() => entries.filter((entry) => (
    (categoryFilter === 'All categories' || entry.category === categoryFilter)
    && (projectFilter === 'All projects' || entry.relatedProjectId === projectFilter)
    && (partnerFilter === 'All partners' || entry.assignedPartner === partnerFilter)
    && (statusFilter === 'All statuses' || entry.status === statusFilter)
  )), [entries, categoryFilter, projectFilter, partnerFilter, statusFilter])
  const visibleDates = getVisibleDates(selectedDateObject, view)
  const today = localDateString(new Date())
  const todayEntries = filteredEntries.filter((entry) => isOnDate(entry, today)).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startTime.localeCompare(b.startTime))
  const weekEnd = localDateString(addDays(parseLocalDate(today) ?? new Date(), 7))
  const upcomingEntries = filteredEntries
    .filter((entry) => entry.endDate >= today && entry.startDate <= weekEnd && entry.status !== 'Completed' && entry.status !== 'Paid' && entry.status !== 'Cancelled')
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startTime.localeCompare(b.startTime))
  const overdueEntries = filteredEntries.filter((entry) => (
    (entry.category === 'Project deadline' || entry.category === 'Task deadline')
    && entry.endDate < today
    && entry.status !== 'Completed'
    && entry.status !== 'Paid'
    && entry.status !== 'Cancelled'
  ) || (
    entry.category === 'Payment due date'
    && entry.status === 'Overdue'
  ))

  const refreshRelatedRecords = async () => {
    const [loadedProjects, loadedTasks, loadedClients, loadedSchedules, loadedPayments] = await Promise.all([
      listRecords<Project>('projects'),
      listRecords<BusinessTask>('tasks'),
      listRecords<Client>('clients'),
      listRecords<PaymentSchedule>('payment-schedules'),
      listRecords<ClientPayment>('payments'),
    ])
    setProjects(loadedProjects)
    setTasks(loadedTasks)
    setClients(loadedClients)
    setSchedules(loadedSchedules)
    setPayments(loadedPayments)
  }

  const shiftDate = (direction: -1 | 1) => {
    if (view === 'month') {
      setSelectedDate(localDateString(new Date(selectedDateObject.getFullYear(), selectedDateObject.getMonth() + direction, 1, 12)))
    } else {
      const days = view === 'week' ? 7 : 1
      setSelectedDate(localDateString(addDays(selectedDateObject, direction * days)))
    }
  }

  const saveEvent = async (input: CalendarEventInput): Promise<boolean> => {
    if (modal?.kind !== 'form') return false
    try {
      const saved = modal.event
        ? await updateRecord<CalendarEvent>('calendar-events', modal.event.id, { ...modal.event, ...input })
        : await createRecord<CalendarEvent>('calendar-events', input)
      setEvents((current) => modal.event
        ? current.map((event) => event.id === saved.id ? saved : event)
        : [saved, ...current])
      setNotice(modal.event ? 'Event updated.' : 'Event created.')
      setModal(null)
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this event.')
      return false
    }
  }

  const openEntry = (entry: CalendarEntry) => {
    if (entry.source === 'event') {
      const event = events.find((item) => item.id === entry.sourceId)
      if (event) setModal({ kind: 'details', event })
      return
    }
    if (entry.source === 'project-deadline' || entry.source === 'payment-schedule') {
      if (entry.relatedProjectId) onOpenProject(entry.relatedProjectId)
    } else onOpenTask(entry.sourceId)
  }

  const deleteEvent = async () => {
    if (modal?.kind !== 'details') return
    try {
      await deleteRecord('calendar-events', modal.event.id)
      setEvents((current) => current.filter((event) => event.id !== modal.event.id))
      setNotice('Event deleted.')
      setConfirmDelete(false)
      setModal(null)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not delete this event.')
    }
  }

  const heading = view === 'month'
    ? formatAppDate(selectedDateObject, { month: 'long', year: 'numeric' })
    : view === 'day'
      ? formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      : `${formatDate(localDateString(visibleDates[0]), { month: 'short', day: 'numeric' })} – ${formatDate(localDateString(visibleDates[6]), { month: 'short', day: 'numeric', year: 'numeric' })}`

  return (
    <div className="page-content calendar-page">
      <div className="calendar-demo-note"><span className="demo-indicator" /> Calendar events and linked workspace records are loaded from the database.</div>
      {notice && <div className="calendar-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
      {loading && <p role="status">Loading calendar records…</p>}
      <header className="calendar-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Calendar &amp; Events</h1><p className="calendar-subtitle">A shared view of project milestones, tasks, and your events.</p></div>
        <button className="calendar-primary-button" onClick={() => { void refreshRelatedRecords().catch((cause: unknown) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh linked records.')); setModal({ kind: 'form', initialDate: selectedDate }) }}><span aria-hidden="true">＋</span> Add event</button>
      </header>

      <section className="calendar-summary-grid" aria-label="Calendar summary">
        <article className="calendar-summary-card"><span>Today</span><strong>{todayEntries.length}</strong><small>{todayEntries.length === 1 ? 'event or deadline' : 'events or deadlines'}</small></article>
        <article className="calendar-summary-card"><span>Next 7 days</span><strong>{upcomingEntries.length}</strong><small>events and linked deadlines</small></article>
        <article className="calendar-summary-card overdue"><span>Overdue</span><strong>{overdueEntries.length}</strong><small>incomplete deadlines</small></article>
      </section>

      <div className="calendar-layout">
        <section className="calendar-main panel" aria-label={`${view} calendar`}>
          <header className="calendar-toolbar">
            <div className="calendar-navigation">
              <button aria-label="Previous period" className="calendar-nav-button" onClick={() => shiftDate(-1)}>‹</button>
              <button aria-label="Next period" className="calendar-nav-button" onClick={() => shiftDate(1)}>›</button>
              <button className="calendar-today-button" onClick={() => setSelectedDate(today)}>Today</button>
              <h2>{heading}</h2>
            </div>
            <div aria-label="Calendar view" className="calendar-view-switch" role="group">
              {(['month', 'week', 'day'] as const).map((calendarView) => <button aria-pressed={view === calendarView} className={view === calendarView ? 'selected' : ''} key={calendarView} onClick={() => setView(calendarView)}>{calendarView[0].toUpperCase() + calendarView.slice(1)}</button>)}
            </div>
          </header>

          <div className="calendar-filters" aria-label="Filter calendar entries">
            <label htmlFor="calendar-filter-category"><span className="visually-hidden">Filter by category</span><select id="calendar-filter-category" onChange={(e) => setCategoryFilter(e.target.value)} value={categoryFilter}><option>All categories</option>{eventCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label htmlFor="calendar-filter-project"><span className="visually-hidden">Filter by project</span><select id="calendar-filter-project" onChange={(e) => setProjectFilter(e.target.value)} value={projectFilter}><option value="All projects">All projects</option>{projects.filter((project) => !project.archivedAt).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
            <label htmlFor="calendar-filter-partner"><span className="visually-hidden">Filter by assigned partner</span><select id="calendar-filter-partner" onChange={(e) => setPartnerFilter(e.target.value)} value={partnerFilter}><option>All partners</option>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
            <label htmlFor="calendar-filter-status"><span className="visually-hidden">Filter by status</span><select id="calendar-filter-status" onChange={(e) => setStatusFilter(e.target.value)} value={statusFilter}><option>All statuses</option>{[...new Set([...eventStatuses, ...paymentScheduleStatuses])].map((status) => <option key={status}>{status}</option>)}</select></label>
          </div>

          <div className={`calendar-grid calendar-${view}`}>
            {view !== 'day' && <div className="calendar-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div>}
            <div className="calendar-date-grid">
              {visibleDates.map((date) => {
                const dateString = localDateString(date)
                const dateEntries = filteredEntries.filter((entry) => isOnDate(entry, dateString))
                const inCurrentMonth = date.getMonth() === selectedDateObject.getMonth()
                return (
                  <div className={`calendar-date-cell${inCurrentMonth || view !== 'month' ? '' : ' outside-month'}${dateString === today ? ' is-today' : ''}${dateString === selectedDate ? ' is-selected' : ''}`} key={dateString}>
                    <button aria-label={`Add event on ${formatDate(dateString, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`} className="calendar-date-number" onClick={() => { setSelectedDate(dateString); setModal({ kind: 'form', initialDate: dateString }); void refreshRelatedRecords().catch((cause: unknown) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh linked records.')) }}>{date.getDate()}</button>
                    <div className="calendar-cell-events">
                      {dateEntries.slice(0, view === 'month' ? 3 : 10).map((entry) => <button aria-label={`${entry.category}: ${entry.title}, ${eventDateLabel(entry)}, ${entry.assignedPartner}, ${entry.status}`} className={`calendar-event-chip ${categoryClass(entry.category)}${entry.source !== 'event' ? ' linked-event' : ''}`} key={entry.id} onClick={() => openEntry(entry)} title={`${entry.category} · ${entry.assignedPartner} · ${entry.status}`}><span className="event-chip-dot" /><span className="event-chip-time">{entry.allDay || !entry.startTime ? 'All day' : formatTime(entry.startTime)}</span><span className="event-chip-title">{entry.title}</span></button>)}
                      {dateEntries.length > (view === 'month' ? 3 : 10) && <span className="calendar-more-events">+{dateEntries.length - (view === 'month' ? 3 : 10)} more</span>}
                      {view === 'day' && dateEntries.length === 0 && <button className="calendar-day-empty-action" onClick={() => setModal({ kind: 'form', initialDate: dateString })}>No events for this day. Add one</button>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="calendar-legend" aria-label="Event category legend">
            {eventCategories.map((category) => <span key={category}><i className={`legend-category-dot ${categoryClass(category)}`} />{category}</span>)}
          </div>
        </section>

        <aside className="calendar-side">
          <section className="panel upcoming-panel">
            <div className="calendar-panel-heading"><div><h2>Today</h2><p>{formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div></div>
            <EventList entries={todayEntries} emptyText="Nothing scheduled today." onOpen={openEntry} />
          </section>
          <section className="panel upcoming-panel">
            <div className="calendar-panel-heading"><div><h2>Upcoming</h2><p>Today and the next seven days</p></div><span className="upcoming-count">{upcomingEntries.length}</span></div>
            <EventList entries={upcomingEntries} emptyText="No upcoming events or deadlines." onOpen={openEntry} />
          </section>
          <section className="panel upcoming-panel overdue-panel">
            <div className="calendar-panel-heading"><div><h2>Overdue</h2><p>Incomplete linked deadlines</p></div><span className="upcoming-count">{overdueEntries.length}</span></div>
            <EventList entries={overdueEntries} emptyText="No overdue deadlines." onOpen={openEntry} />
          </section>
        </aside>
      </div>
      <p className="calendar-reminder-footer">Reminder delivery, browser notifications, and background scheduling are not enabled in this demo.</p>

      {modal?.kind === 'form' && <CalendarEventForm clients={clients} event={modal.event} initialDate={modal.initialDate} onCancel={() => setModal(null)} onSave={saveEvent} projects={projects.filter((project) => !project.archivedAt || project.id === modal.event?.relatedProjectId)} tasks={tasks.filter((task) => !task.archivedAt || task.id === modal.event?.relatedTaskId)} />}
      {modal?.kind === 'details' && (
        <div className="calendar-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) { setModal(null); setConfirmDelete(false) } }}>
          <section aria-labelledby="calendar-details-title" aria-modal="true" className="calendar-modal calendar-details-modal" role="dialog">
            <header className="calendar-modal-header"><div><p className="eyebrow">EVENT DETAILS</p><h2 id="calendar-details-title">{modal.event.title}</h2></div><button aria-label="Close event details" className="calendar-close-button" onClick={() => { setModal(null); setConfirmDelete(false) }}>×</button></header>
            <div className="calendar-detail-content">
              <span className={`calendar-category-badge ${categoryClass(modal.event.category)}`}>{modal.event.category}</span>
              <p>{eventDateLabel({ ...modal.event, source: 'event', sourceId: modal.event.id })}</p>
              <p><strong>Status</strong><span>{modal.event.status}</span></p>
              <p><strong>Assigned partner</strong><span>{modal.event.assignedPartner}</span></p>
              {modal.event.description && <p className="calendar-detail-description">{modal.event.description}</p>}
              <p><strong>Reminder</strong><span>{modal.event.reminder === 'None' ? 'None' : `${modal.event.reminder} · Not delivered by this demo`}</span></p>
              {modal.event.relatedClientId && <p><strong>Client</strong><span>{clients.find((client) => client.id === modal.event?.relatedClientId)?.contactName ?? 'Linked client record unavailable'}</span></p>}
              {modal.event.relatedClientId && onOpenClient && <button className="calendar-related-link" onClick={() => { const id = modal.event?.relatedClientId; setModal(null); if (id) onOpenClient(id) }}>Open related client <span aria-hidden="true">→</span></button>}
              {modal.event.relatedProjectId && <button className="calendar-related-link" onClick={() => { const id = modal.event?.relatedProjectId; setModal(null); if (id) onOpenProject(id) }}>Open related project <span aria-hidden="true">→</span></button>}
              {modal.event.relatedTaskId && <button className="calendar-related-link" onClick={() => { const id = modal.event?.relatedTaskId; setModal(null); if (id) onOpenTask(id) }}>Open related task <span aria-hidden="true">→</span></button>}
            </div>
            {confirmDelete ? <div className="calendar-delete-confirm" role="alert"><p>Delete “{modal.event.title}”? This cannot be undone.</p><button className="calendar-secondary-button" onClick={() => setConfirmDelete(false)}>Keep event</button><button className="calendar-danger-button" onClick={deleteEvent}>Delete event</button></div> : <footer className="calendar-detail-actions"><button className="calendar-danger-button" onClick={() => setConfirmDelete(true)}>Delete</button><span /><button className="calendar-secondary-button" onClick={() => { setModal({ kind: 'form', event: modal.event, initialDate: modal.event.startDate }); setConfirmDelete(false); void refreshRelatedRecords().catch((cause: unknown) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh linked records.')) }}>Edit event</button><button className="calendar-primary-button" onClick={() => setModal(null)}>Done</button></footer>}
          </section>
        </div>
      )}
    </div>
  )
}

function EventList({ entries, emptyText, onOpen }: { entries: CalendarEntry[]; emptyText: string; onOpen: (entry: CalendarEntry) => void }) {
  if (!entries.length) return <p className="calendar-empty-list">{emptyText}</p>
  return <ul className="calendar-upcoming-list">{entries.map((entry) => <li key={`${entry.source}:${entry.sourceId}`}><button className="calendar-upcoming-item" onClick={() => onOpen(entry)}><span className={`upcoming-mark ${categoryClass(entry.category)}`} /><span className="upcoming-copy"><strong>{entry.title}</strong><small>{entry.category} · {eventDateLabel(entry)}</small><small>{entry.assignedPartner}{entry.source !== 'event' ? ' · linked record' : ''}</small></span><span aria-hidden="true" className="upcoming-arrow">›</span></button></li>)}</ul>
}
