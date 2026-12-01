import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRecord, deleteRecord, listRecords, updateRecord } from '../api'
import { cashReceived } from '../finance/financeCalculations'
import type { ClientPayment } from '../finance/financeTypes'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import { formatCurrency, formatDate as formatAppDate } from '../utils/formatting'
import {
  projectCategories,
  projectPartners,
  projectPriorities,
  projectStatuses,
  type Project,
  type ProjectCategory,
  type ProjectInput,
  type ProjectPartner,
  type ProjectPriority,
  type ProjectSort,
  type ProjectStatus,
} from './projectTypes'
import './projects.css'

type Props = {
  initialProjectId?: string | null
  onInitialProjectOpened?: () => void
  initialCreateProject?: boolean
  onInitialCreateProjectHandled?: () => void
}

type ProjectFormValues = {
  name: string
  clientName: string
  clientEmail: string
  clientPhone: string
  description: string
  requirements: string
  category: ProjectCategory
  status: ProjectStatus
  priority: ProjectPriority
  progress: string
  startDate: string
  deadline: string
  budget: string
  amountReceived: string
  assignedPartner: ProjectPartner
  liveWebsiteUrl: string
  githubUrl: string
  vercelUrl: string
  domainHostingNotes: string
  technologies: string
  tasks: string
  deliverables: string
  issues: string
  internalNotes: string
}

type ModalState =
  | { kind: 'form'; project?: Project }
  | { kind: 'archive'; project: Project }
  | null

const emptyForm: ProjectFormValues = {
  name: '',
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  description: '',
  requirements: '',
  category: 'Website',
  status: 'Planning',
  priority: 'Medium',
  progress: '0',
  startDate: '',
  deadline: '',
  budget: '0',
  amountReceived: '0',
  assignedPartner: 'Jordan Miller',
  liveWebsiteUrl: '',
  githubUrl: '',
  vercelUrl: '',
  domainHostingNotes: '',
  technologies: '',
  tasks: '',
  deliverables: '',
  issues: '',
  internalNotes: '',
}

function toFormValues(project?: Project, receivedAmount = 0): ProjectFormValues {
  if (!project) return { ...emptyForm }
  return {
    name: project.name,
    clientName: project.clientName,
    clientEmail: project.clientContact?.email ?? '',
    clientPhone: project.clientContact?.phone ?? '',
    description: project.description,
    requirements: project.requirements,
    category: project.category,
    status: project.status,
    priority: project.priority,
    progress: String(project.progress),
    startDate: project.startDate,
    deadline: project.deadline,
    budget: String(project.budget),
    amountReceived: String(receivedAmount),
    assignedPartner: project.assignedPartner,
    liveWebsiteUrl: project.liveWebsiteUrl ?? '',
    githubUrl: project.githubUrl ?? '',
    vercelUrl: project.vercelUrl ?? '',
    domainHostingNotes: project.domainHostingNotes ?? '',
    technologies: project.technologies.join(', '),
    tasks: project.tasks.join('\n'),
    deliverables: project.deliverables.join('\n'),
    issues: project.issues.join('\n'),
    internalNotes: project.internalNotes.join('\n'),
  }
}

function splitList(value: string, separator: RegExp): string[] {
  return value.split(separator).map((item) => item.trim()).filter(Boolean)
}

function parseProjectForm(values: ProjectFormValues): ProjectInput {
  return {
    name: values.name.trim(),
    clientName: values.clientName.trim(),
    clientContact: {
      ...(values.clientEmail.trim() ? { email: values.clientEmail.trim() } : {}),
      ...(values.clientPhone.trim() ? { phone: values.clientPhone.trim() } : {}),
    },
    description: values.description.trim(),
    requirements: values.requirements.trim(),
    category: values.category,
    status: values.status,
    priority: values.priority,
    progress: Number(values.progress),
    startDate: values.startDate,
    deadline: values.deadline,
    budget: Number(values.budget),
    amountReceived: Number(values.amountReceived),
    assignedPartner: values.assignedPartner,
    ...(values.liveWebsiteUrl.trim() ? { liveWebsiteUrl: values.liveWebsiteUrl.trim() } : {}),
    ...(values.githubUrl.trim() ? { githubUrl: values.githubUrl.trim() } : {}),
    ...(values.vercelUrl.trim() ? { vercelUrl: values.vercelUrl.trim() } : {}),
    ...(values.domainHostingNotes.trim() ? { domainHostingNotes: values.domainHostingNotes.trim() } : {}),
    technologies: splitList(values.technologies, /,/),
    tasks: splitList(values.tasks, /\n/),
    deliverables: splitList(values.deliverables, /\n/),
    issues: splitList(values.issues, /\n/),
    internalNotes: splitList(values.internalNotes, /\n/),
  }
}

function validateForm(values: ProjectFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  const name = values.name.trim()
  const clientName = values.clientName.trim()
  if (!name) errors.name = 'Enter a project name.'
  else if (name.length > 100) errors.name = 'Project name must be 100 characters or fewer.'
  if (!clientName) errors.clientName = 'Enter a client name.'
  else if (clientName.length > 100) errors.clientName = 'Client name must be 100 characters or fewer.'
  if (values.clientEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.clientEmail.trim())) {
    errors.clientEmail = 'Enter a valid email address.'
  }
  if (!values.startDate) errors.startDate = 'Choose a start date.'
  if (!values.deadline) errors.deadline = 'Choose a deadline.'
  if (values.startDate && values.deadline && values.deadline < values.startDate) {
    errors.deadline = 'Deadline must be on or after the start date.'
  }

  const progress = Number(values.progress)
  if (!values.progress.trim() || !Number.isFinite(progress) || progress < 0 || progress > 100) {
    errors.progress = 'Enter a progress value from 0 to 100.'
  }
  for (const [field, label, value] of [
    ['budget', 'Budget', values.budget],
    ['amountReceived', 'Amount received', values.amountReceived],
  ]) {
    const amount = Number(value)
    if (!value.trim() || !Number.isFinite(amount) || amount < 0) {
      errors[field] = `${label} must be a non-negative number.`
    }
  }

  for (const [field, label, value] of [
    ['liveWebsiteUrl', 'Website URL', values.liveWebsiteUrl],
    ['githubUrl', 'GitHub URL', values.githubUrl],
    ['vercelUrl', 'Vercel URL', values.vercelUrl],
  ]) {
    if (!value.trim()) continue
    try {
      const url = new URL(value.trim())
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported URL protocol')
    } catch {
      errors[field] = `${label} must be a valid http or https URL.`
    }
  }
  return errors
}

function formatDate(value: string): string {
  if (!value) return 'Not set'
  return formatAppDate(value)
}

async function loadProjectWorkspaceData() {
  const [projects, payments] = await Promise.all([
    listRecords<Project>('projects'),
    listRecords<ClientPayment>('payments'),
  ])
  return { projects, payments }
}

function Badge({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`project-badge ${className}`}>{children}</span>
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

function ProjectForm({
  project,
  receivedAmount,
  onCancel,
  onSave,
}: {
  project?: Project
  receivedAmount: number
  onCancel: () => void
  onSave: (input: ProjectInput) => Promise<boolean>
}) {
  const [values, setValues] = useState(() => toFormValues(project, receivedAmount))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const dialogRef = useDialogKeyboard<HTMLElement>(onCancel)

  const setField = (field: keyof ProjectFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setFormError('')
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    const validationErrors = validateForm(values)
    setErrors(validationErrors)
    if (Object.values(validationErrors).some(Boolean)) return

    savingRef.current = true
    setSaving(true)
    try {
      const input = parseProjectForm(values)
      input.amountReceived = project?.amountReceived ?? 0
      if (!await onSave(input)) {
        setFormError('This project could not be saved. Please try again.')
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Project save failed.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const textField = (
    field: keyof ProjectFormValues,
    label: string,
    options: { required?: boolean; type?: string; placeholder?: string; hint?: string; readOnly?: boolean } = {},
  ) => (
    <label className="project-field" htmlFor={`project-${field}`}>
      <span>{label}{options.required && <b aria-hidden="true"> *</b>}</span>
      <input
        autoComplete="off"
        data-autofocus={field === 'name' ? 'true' : undefined}
        id={`project-${field}`}
        onChange={(event) => setField(field, event.target.value)}
        placeholder={options.placeholder}
        required={options.required}
        readOnly={options.readOnly}
        type={options.type ?? 'text'}
        value={values[field]}
        aria-invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? `project-${field}-error` : options.hint ? `project-${field}-hint` : undefined}
      />
      {options.hint && <small id={`project-${field}-hint`}>{options.hint}</small>}
      {errors[field] && <small className="field-error" id={`project-${field}-error`}>{errors[field]}</small>}
    </label>
  )

  const textArea = (field: keyof ProjectFormValues, label: string, placeholder: string, rows = 3) => (
    <label className="project-field project-field-wide" htmlFor={`project-${field}`}>
      <span>{label}</span>
      <textarea
        id={`project-${field}`}
        onChange={(event) => setField(field, event.target.value)}
        placeholder={placeholder}
        rows={rows}
        value={values[field]}
      />
    </label>
  )

  const selectField = <T extends string>(
    field: keyof ProjectFormValues,
    label: string,
    choices: readonly T[],
  ) => (
    <label className="project-field" htmlFor={`project-${field}`}>
      <span>{label}</span>
      <select
        id={`project-${field}`}
        onChange={(event) => setField(field, event.target.value)}
        value={values[field]}
      >
        {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
      </select>
    </label>
  )

  return (
    <div className="project-modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="project-form-title" aria-modal="true" className="project-modal project-form-modal" ref={dialogRef} role="dialog" tabIndex={-1}>
        <header className="project-modal-header">
          <div>
            <p className="project-modal-eyebrow">{project ? 'EDIT PROJECT' : 'NEW PROJECT'}</p>
            <h2 id="project-form-title">{project ? 'Edit project' : 'Add a project'}</h2>
            <p>Keep project details and links together in one place.</p>
          </div>
          <button aria-label="Close form" className="project-icon-button" disabled={saving} onClick={onCancel} type="button">×</button>
        </header>
        <form className="project-form" noValidate onSubmit={submit}>
          <div className="project-form-body">
            <div className="project-form-section">
              <h3>Project details</h3>
              <div className="project-form-grid">
                {textField('name', 'Project name', { required: true, placeholder: 'e.g. Northstar Studio' })}
                {textField('clientName', 'Client name', { required: true, placeholder: 'e.g. Northstar Studio' })}
                {textField('clientEmail', 'Client email', { type: 'email', placeholder: 'name@company.com' })}
                {textField('clientPhone', 'Client phone', { type: 'tel', placeholder: '+1 (555) 000-0000' })}
                {selectField('category', 'Category', projectCategories)}
                {selectField('status', 'Status', projectStatuses)}
                {selectField('priority', 'Priority', projectPriorities)}
                {selectField('assignedPartner', 'Assigned partner', projectPartners)}
                {textField('startDate', 'Start date', { required: true, type: 'date' })}
                {textField('deadline', 'Deadline', { required: true, type: 'date' })}
                {textField('progress', 'Progress (%)', { type: 'number', placeholder: '0–100' })}
                {textField('budget', 'Agreed budget (INR)', { type: 'number', placeholder: '0.00' })}
                {textField('amountReceived', 'Amount received (INR)', { type: 'number', readOnly: true, hint: 'Based on recorded payments.' })}
                <div className="project-form-helper">Outstanding balance is calculated from the budget less recorded receipts and refunds.</div>
                {textArea('description', 'Description', 'What is this project about?')}
                {textArea('requirements', 'Requirements', 'Key scope, constraints, or client expectations')}
              </div>
            </div>

            <div className="project-form-section">
              <h3>Website &amp; repository</h3>
              <div className="project-form-grid">
                {textField('liveWebsiteUrl', 'Live website URL', { placeholder: 'https://example.com' })}
                {textField('githubUrl', 'GitHub repository URL', { placeholder: 'https://github.com/owner/repo' })}
                {textField('vercelUrl', 'Vercel deployment URL', { placeholder: 'https://project.vercel.app' })}
                {textArea('domainHostingNotes', 'Domain & hosting notes', 'Registrar, renewal, hosting details', 2)}
              </div>
            </div>

            <div className="project-form-section">
              <h3>Delivery notes</h3>
              <div className="project-form-grid">
                {textField('technologies', 'Technologies', { placeholder: 'React, TypeScript, Vercel', hint: 'Separate technologies with commas.' })}
                {textArea('tasks', 'Tasks', 'One item per line')}
                {textArea('deliverables', 'Deliverables', 'One item per line')}
                {textArea('issues', 'Issues & bugs', 'One item per line')}
                {textArea('internalNotes', 'Internal notes', 'Shared notes for the two partners')}
              </div>
            </div>
            {formError && <p className="project-form-error" role="alert">{formError}</p>}
          </div>
          <footer className="project-modal-footer">
            <span className="project-required-note"><b>*</b> Required fields</span>
            <div><button className="project-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="project-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button></div>
          </footer>
        </form>
      </section>
    </div>
  )
}

function ProjectDetails({
  project,
  receivedAmount,
  onBack,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
}: {
  project: Project
  receivedAmount: number
  onBack: () => void
  onEdit: () => void
  onArchive: () => void
  onRestore: () => void
  onDelete: () => void
}) {
  const outstanding = Math.max(0, project.budget - receivedAmount)
  const links = [
    ['Live website', project.liveWebsiteUrl],
    ['GitHub repository', project.githubUrl],
    ['Vercel deployment', project.vercelUrl],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]))
  const lists: [string, string[]][] = [
    ['Related tasks', project.tasks],
    ['Deliverables', project.deliverables],
    ['Issues & bugs', project.issues],
    ['Internal notes', project.internalNotes],
  ]

  return (
    <div className="project-details-page">
      <div className="project-back-row"><button className="project-back-button" onClick={onBack}><span aria-hidden="true">←</span> All projects</button><span className="project-detail-id">{project.id}</span></div>
      {project.archivedAt && <div className="project-archived-banner">This project is archived. Restore it to include it in the active project list.</div>}
      <section className="project-detail-hero">
        <div className="project-detail-title">
          <span className={`project-category-icon category-${project.category.toLowerCase().replace(/[^a-z]+/g, '-')}`} aria-hidden="true">{categoryMark(project.category)}</span>
          <div><div className="project-detail-badges"><Badge className={`status-${statusClass(project.status)}`}>{project.status}</Badge><Badge className={`priority-${project.priority.toLowerCase()}`}>{project.priority} priority</Badge><Badge className="category-badge">{project.category}</Badge></div><h1>{project.name}</h1><p>{project.clientName} <span>·</span> Managed by {project.assignedPartner}</p></div>
        </div>
        <div className="project-detail-actions">
          {project.archivedAt ? <><button className="project-secondary-button" onClick={onRestore}>Restore project</button><button className="project-danger-button" onClick={onDelete}>Delete permanently</button></> : <><button className="project-secondary-button" onClick={onEdit}>Edit project</button><button className="project-danger-button" onClick={onArchive}>Archive</button></>}
        </div>
      </section>
      <section className="project-detail-progress panel">
        <div><span>Project progress</span><strong>{project.progress}%</strong></div>
        <div className="project-progress-track"><span style={{ width: `${project.progress}%` }} /></div>
        <small>{project.progress >= 100 ? 'All planned work marked complete.' : `${Math.max(0, 100 - project.progress)}% of planned work remaining`}</small>
      </section>
      <div className="project-detail-grid">
        <div className="project-detail-main">
          <section className="panel project-detail-panel">
            <h2>Project overview</h2>
            <p className="detail-description">{project.description || 'No project description has been added.'}</p>
            <div className="project-info-grid">
              <Info label="Category" value={project.category} />
              <Info label="Priority" value={project.priority} />
              <Info label="Start date" value={formatDate(project.startDate)} />
              <Info label="Deadline" value={formatDate(project.deadline)} />
              <Info label="Assigned partner" value={project.assignedPartner} />
              <Info label="Client" value={project.clientName} />
            </div>
            <div className="detail-subsection"><h3>Requirements</h3><p>{project.requirements || 'No requirements recorded yet.'}</p></div>
            <div className="detail-subsection"><h3>Technologies</h3>{project.technologies.length ? <div className="technology-list">{project.technologies.map((technology) => <Badge className="technology-badge" key={technology}>{technology}</Badge>)}</div> : <p>No technologies added.</p>}</div>
          </section>
          <section className="panel project-detail-panel">
            <h2>Delivery &amp; notes</h2>
            {lists.map(([label, items]) => <div className="detail-list-section" key={label}><h3>{label}</h3>{items.length ? <ul>{items.map((item, index) => <li key={`${label}-${index}`}>{item}</li>)}</ul> : <p>Nothing added yet.</p>}</div>)}
          </section>
        </div>
        <aside className="project-detail-aside">
          <section className="panel project-detail-panel">
            <h2>Client contact</h2>
            <p className="detail-client-name">{project.clientName}</p>
            {project.clientContact?.email ? <a href={`mailto:${project.clientContact.email}`}>{project.clientContact.email}</a> : <p className="detail-muted">No email added.</p>}
            {project.clientContact?.phone ? <a href={`tel:${project.clientContact.phone}`}>{project.clientContact.phone}</a> : <p className="detail-muted">No phone added.</p>}
          </section>
          <section className="panel project-detail-panel">
            <h2>Project finances</h2>
            <div className="finance-row"><span>Agreed budget</span><strong>{formatCurrency(project.budget, project.currency ?? 'USD')}</strong></div>
            <div className="finance-row"><span>Amount received</span><strong>{formatCurrency(receivedAmount, project.currency ?? 'USD')}</strong></div>
            <div className="finance-row finance-outstanding"><span>Outstanding</span><strong>{formatCurrency(outstanding, project.currency ?? 'USD')}</strong></div>
            <p className="detail-muted">Based on recorded receipts and refunds in Finance.</p>
          </section>
          <section className="panel project-detail-panel">
            <h2>Website &amp; repository</h2>
            {links.length ? <div className="detail-links">{links.map(([label, url]) => <a href={url} key={label} rel="noreferrer" target="_blank"><span>{label}</span><span aria-hidden="true">↗</span></a>)}</div> : <p className="detail-muted">No website or repository links added.</p>}
            {project.domainHostingNotes && <div className="domain-notes"><h3>Domain &amp; hosting</h3><p>{project.domainHostingNotes}</p></div>}
          </section>
          <section className="panel project-detail-panel detail-meta">
            <h2>Record details</h2>
            <p>Created {formatDate(project.createdAt.slice(0, 10))}</p>
            <p>Updated {formatDate(project.updatedAt.slice(0, 10))}</p>
            {project.archivedAt && <p>Archived {formatDate(project.archivedAt.slice(0, 10))}</p>}
          </section>
        </aside>
      </div>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="project-info-item"><small>{label}</small><strong>{value}</strong></div>
}

function statusClass(status: ProjectStatus): string {
  return status.toLowerCase().replace(/\s+/g, '-')
}

function categoryMark(category: ProjectCategory): string {
  const marks: Record<ProjectCategory, string> = {
    Website: 'W',
    'Web App': 'A',
    'E-commerce': 'E',
    'Mobile App': 'M',
    Other: '•',
  }
  return marks[category]
}

export default function ProjectsPage({ initialProjectId, onInitialProjectOpened, initialCreateProject, onInitialCreateProjectHandled }: Props) {
  const [projects, setProjects] = useState<Project[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [partnerFilter, setPartnerFilter] = useState('All partners')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [sort, setSort] = useState<ProjectSort>('newest')
  const [showArchived, setShowArchived] = useState(false)
  const [modal, setModal] = useState<ModalState>(null)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId ?? null)
  const [notice, setNotice] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase()

  useEffect(() => {
    let active = true
    loadProjectWorkspaceData()
      .then(({ projects: records, payments: recordedPayments }) => {
        if (active) {
          setProjects(records)
          setPayments(recordedPayments)
        }
      })
      .catch((error: unknown) => { if (active) setNotice(error instanceof Error ? error.message : 'Could not load projects.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (initialCreateProject) {
      setSelectedProjectId(null)
      setModal({ kind: 'form' })
      onInitialCreateProjectHandled?.()
    }
  }, [initialCreateProject, onInitialCreateProjectHandled])

  useEffect(() => {
    if (!initialProjectId || loading) return
    const project = projects.find((item) => item.id === initialProjectId)
    if (project) {
      setSelectedProjectId(project.id)
      setShowArchived(Boolean(project.archivedAt))
    }
    onInitialProjectOpened?.()
  }, [initialProjectId, onInitialProjectOpened, projects, loading])

  const selectedProject = projects.find((project) => project.id === selectedProjectId)
  const receivedAmountFor = (project: Project) => cashReceived(
    payments.filter((payment) => payment.projectId === project.id),
    undefined,
    project.currency ?? 'USD',
  )
  const activeProjects = projects.filter((project) => !project.archivedAt)
  const summary = {
    total: activeProjects.length,
    active: activeProjects.filter((project) => project.status !== 'Completed' && project.status !== 'On Hold').length,
    completed: activeProjects.filter((project) => project.status === 'Completed').length,
    onHold: activeProjects.filter((project) => project.status === 'On Hold').length,
  }

  const filteredProjects = useMemo(() => {
    const visible = projects.filter((project) => {
      if (Boolean(project.archivedAt) !== showArchived) return false
      if (normalizedQuery && !`${project.name} ${project.clientName}`.toLocaleLowerCase().includes(normalizedQuery)) return false
      if (statusFilter !== 'All statuses' && project.status !== statusFilter) return false
      if (partnerFilter !== 'All partners' && project.assignedPartner !== partnerFilter) return false
      if (priorityFilter !== 'All priorities' && project.priority !== priorityFilter) return false
      return true
    })

    return visible.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'progress') return b.progress - a.progress
      if (sort === 'deadline') return a.deadline.localeCompare(b.deadline)
      return b.createdAt.localeCompare(a.createdAt)
    })
  }, [projects, showArchived, normalizedQuery, statusFilter, partnerFilter, priorityFilter, sort])

  const refreshProjects = async () => {
    const data = await loadProjectWorkspaceData()
    setProjects(data.projects)
    setPayments(data.payments)
  }
  useWorkspaceDataRefresh(refreshProjects, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh projects.'))
  const clearFilters = () => {
    setQuery('')
    setStatusFilter('All statuses')
    setPartnerFilter('All partners')
    setPriorityFilter('All priorities')
  }

  const saveProject = async (input: ProjectInput): Promise<boolean> => {
    if (modal?.kind !== 'form') return false
    if (modal.project) {
      const updated = await updateRecord<Project>('projects', modal.project.id, {
        ...input,
        currency: modal.project.currency ?? 'USD',
      })
      setSelectedProjectId(updated.id)
      setNotice('Project changes saved.')
    } else {
      await createRecord<Project>('projects', { ...input, currency: 'INR' })
      setSelectedProjectId(null)
      setNotice('Project added.')
    }
    await refreshProjects()
    setModal(null)
    return true
  }

  const archiveProject = async () => {
    if (modal?.kind !== 'archive') return
    try {
      await updateRecord<Project>('projects', modal.project.id, { ...modal.project, archivedAt: new Date().toISOString() })
      setNotice('Project archived. You can restore it from Archived projects.')
      setSelectedProjectId(null)
      await refreshProjects()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Project archive failed.')
    }
    setModal(null)
  }

  const restoreProject = async (project: Project) => {
    try {
      await updateRecord<Project>('projects', project.id, { ...project, archivedAt: null })
      await refreshProjects()
      setNotice('Project restored to the active project list.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Project restore failed.')
    }
  }

  const removeProject = async (project: Project) => {
    try {
      await deleteRecord('projects', project.id)
      setSelectedProjectId(null)
      await refreshProjects()
      setNotice('Project deleted.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Project deletion failed.')
    }
  }

  if (selectedProject) {
    return (
      <div className="page-content projects-page">
        <div className="projects-demo-note"><span className="demo-indicator" /> Project records are stored in the workspace database.</div>
        {notice && <div className="project-notice" role="status"><span aria-hidden="true">✓</span>{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
        <ProjectDetails
          onArchive={() => setModal({ kind: 'archive', project: selectedProject })}
          onBack={() => { setSelectedProjectId(null); setNotice('') }}
          onEdit={() => setModal({ kind: 'form', project: selectedProject })}
          onRestore={() => restoreProject(selectedProject)}
          onDelete={() => {
            if (window.confirm(`Permanently delete "${selectedProject.name}"?`)) void removeProject(selectedProject)
          }}
          project={selectedProject}
          receivedAmount={receivedAmountFor(selectedProject)}
        />
        {modal?.kind === 'form' && <ProjectForm onCancel={() => setModal(null)} onSave={saveProject} project={modal.project} receivedAmount={modal.project ? receivedAmountFor(modal.project) : 0} />}
        {modal?.kind === 'archive' && <ArchiveConfirmation onCancel={() => setModal(null)} onConfirm={archiveProject} project={modal.project} />}
      </div>
    )
  }

  return (
    <div className="page-content projects-page">
      <div className="projects-demo-note"><span className="demo-indicator" /> Project records are stored in the workspace database.</div>
      <header className="projects-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Projects &amp; Websites</h1><p className="projects-subtitle">A clear view of every client project, from kickoff to launch.</p></div>
        <button className="project-primary-button project-add-button" onClick={() => { setNotice(''); setModal({ kind: 'form' }) }}><span aria-hidden="true">＋</span> Add project</button>
      </header>

      {notice && <div className="project-notice" role="status"><span aria-hidden="true">✓</span>{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
      {loading && <div className="project-notice" role="status">Loading projects…</div>}

      <section aria-label="Project summary" className="project-summary-grid">
        <SummaryCard label="Total projects" value={summary.total} detail="In your workspace" tone="blue" mark="▤" />
        <SummaryCard label="Active projects" value={summary.active} detail="Planning through client review" tone="green" mark="↗" />
        <SummaryCard label="Completed" value={summary.completed} detail="Successfully delivered" tone="purple" mark="✓" />
        <SummaryCard label="On hold" value={summary.onHold} detail="Waiting to resume" tone="amber" mark="Ⅱ" />
      </section>

      <section aria-label="Project list" className="panel projects-list-panel">
        <div className="projects-list-heading">
          <div><h2>{showArchived ? 'Archived projects' : 'All projects'} <span>{filteredProjects.length}</span></h2><p>{showArchived ? 'Archived projects can be restored at any time.' : 'Search, filter, and open a project to see the full picture.'}</p></div>
          <button aria-pressed={showArchived} className={`archive-toggle${showArchived ? ' selected' : ''}`} onClick={() => { setShowArchived(!showArchived); clearFilters() }}>{showArchived ? 'View active projects' : 'Archived projects'}</button>
        </div>
        <div className="projects-toolbar">
          <label className="project-search">
            <span aria-hidden="true">⌕</span>
            <span className="visually-hidden">Search projects or clients</span>
            <input onChange={(event) => setQuery(event.target.value)} placeholder="Search projects or clients..." value={query} />
            {query && <button aria-label="Clear project search" onClick={() => setQuery('')} type="button">×</button>}
          </label>
          <div className="project-filter-group">
            <label className="visually-hidden" htmlFor="project-status-filter">Filter by status</label>
            <select id="project-status-filter" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
              <option>All statuses</option>{projectStatuses.map((status) => <option key={status}>{status}</option>)}
            </select>
            <label className="visually-hidden" htmlFor="project-partner-filter">Filter by partner</label>
            <select id="project-partner-filter" onChange={(event) => setPartnerFilter(event.target.value)} value={partnerFilter}>
              <option>All partners</option>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}
            </select>
            <label className="visually-hidden" htmlFor="project-priority-filter">Filter by priority</label>
            <select id="project-priority-filter" onChange={(event) => setPriorityFilter(event.target.value)} value={priorityFilter}>
              <option>All priorities</option>{projectPriorities.map((priority) => <option key={priority}>{priority}</option>)}
            </select>
            <label className="visually-hidden" htmlFor="project-sort">Sort projects</label>
            <select className="project-sort-select" id="project-sort" onChange={(event) => setSort(event.target.value as ProjectSort)} value={sort}>
              <option value="newest">Newest</option><option value="deadline">Deadline</option><option value="progress">Progress</option><option value="name">Project name</option>
            </select>
          </div>
        </div>

        {filteredProjects.length ? (
          <div className="project-card-grid">
            {filteredProjects.map((project) => (
              <ProjectCard
                key={project.id}
                onOpen={() => { setNotice(''); setSelectedProjectId(project.id) }}
                onRestore={() => restoreProject(project)}
                project={project}
                receivedAmount={receivedAmountFor(project)}
              />
            ))}
          </div>
        ) : (
          <div className="projects-empty-state">
            <span aria-hidden="true">{showArchived ? '↗' : '⌕'}</span>
            <h3>{showArchived ? 'No archived projects' : normalizedQuery || statusFilter !== 'All statuses' || partnerFilter !== 'All partners' || priorityFilter !== 'All priorities' ? 'No projects found' : 'Your next project starts here'}</h3>
            <p>{showArchived ? 'Archived projects will appear here and can be restored.' : normalizedQuery || statusFilter !== 'All statuses' || partnerFilter !== 'All partners' || priorityFilter !== 'All priorities' ? 'Try adjusting your search or filters.' : 'Add a project to start organizing your client work.'}</p>
            {showArchived || normalizedQuery || statusFilter !== 'All statuses' || partnerFilter !== 'All partners' || priorityFilter !== 'All priorities'
              ? <button className="project-secondary-button" onClick={clearFilters}>Clear filters</button>
              : <button className="project-primary-button" onClick={() => setModal({ kind: 'form' })}>＋ Add project</button>}
          </div>
        )}
      </section>

      <footer className="projects-footer"><span>Project records are loaded from MongoDB.</span><span>Changes persist after refresh.</span></footer>

      {modal?.kind === 'form' && <ProjectForm onCancel={() => setModal(null)} onSave={saveProject} project={modal.project} receivedAmount={modal.project ? receivedAmountFor(modal.project) : 0} />}
      {modal?.kind === 'archive' && <ArchiveConfirmation onCancel={() => setModal(null)} onConfirm={archiveProject} project={modal.project} />}
    </div>
  )
}

function SummaryCard({ label, value, detail, tone, mark }: { label: string; value: number; detail: string; tone: string; mark: string }) {
  return (
    <article className="project-summary-card">
      <div><span>{label}</span><i className={`summary-mark ${tone}`} aria-hidden="true">{mark}</i></div>
      <strong>{value}</strong><small>{detail}</small>
    </article>
  )
}

function ProjectCard({ project, receivedAmount, onOpen, onRestore }: { project: Project; receivedAmount: number; onOpen: () => void; onRestore: () => void }) {
  const outstanding = Math.max(0, project.budget - receivedAmount)
  return (
    <article className={`project-card${project.archivedAt ? ' archived' : ''}`}>
      <button aria-label={`Open ${project.name} project details`} className="project-card-main" onClick={onOpen}>
        <div className="project-card-top">
          <span className={`project-category-icon category-${project.category.toLowerCase().replace(/[^a-z]+/g, '-')}`} aria-hidden="true">{categoryMark(project.category)}</span>
          <span className="project-card-top-meta"><Badge className={`status-${statusClass(project.status)}`}>{project.status}</Badge><span className={`project-priority-dot ${project.priority.toLowerCase()}`} title={`${project.priority} priority`} /></span>
        </div>
        <h3>{project.name}</h3>
        <p className="project-card-client">{project.clientName}<span>·</span>{project.category}</p>
        <p className="project-card-description">{project.description || 'No description provided.'}</p>
        <div className="project-card-progress"><div><span>Progress</span><strong>{project.progress}%</strong></div><div className="project-progress-track"><span style={{ width: `${project.progress}%` }} /></div></div>
        <div className="project-card-meta"><span><small>Deadline</small><strong>{formatDate(project.deadline)}</strong></span><span><small>Partner</small><strong>{project.assignedPartner.split(' ')[0]}</strong></span></div>
      </button>
      <div className="project-card-footer"><span><small>Outstanding</small><strong>{formatCurrency(outstanding, project.currency ?? 'USD')}</strong></span>{project.archivedAt ? <button className="restore-card-button" onClick={onRestore}>Restore</button> : <button aria-label={`View ${project.name} details`} className="project-card-open" onClick={onOpen}>View details <span aria-hidden="true">→</span></button>}</div>
    </article>
  )
}

function ArchiveConfirmation({ project, onCancel, onConfirm }: { project: Project; onCancel: () => void; onConfirm: () => void }) {
  const dialogRef = useDialogKeyboard<HTMLElement>(onCancel)

  return (
    <div className="project-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="archive-dialog-title" aria-modal="true" className="project-modal archive-confirmation" ref={dialogRef} role="dialog" tabIndex={-1}>
        <span className="archive-warning-mark" aria-hidden="true">!</span>
        <h2 id="archive-dialog-title">Archive this project?</h2>
        <p><strong>{project.name}</strong> will be removed from the active list. You can restore it later from Archived projects.</p>
        <div><button data-autofocus="true" className="project-secondary-button" onClick={onCancel}>Cancel</button><button className="project-danger-button" onClick={onConfirm}>Archive project</button></div>
      </section>
    </div>
  )
}
