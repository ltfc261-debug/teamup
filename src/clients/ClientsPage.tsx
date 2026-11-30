import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRecord, deleteRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import {
  clientSources,
  clientStatuses,
  clientTypes,
  communicationTypes,
  leadStages,
  type Client,
  type ClientCommunication,
  type ClientFollowUp,
  type ClientInput,
  type ClientSort,
  type CommunicationType,
  type LeadStage,
} from './clientTypes'
import type { CalendarEventInput } from '../calendar/calendarTypes'
import { formatMinorUnits, withInvoicePaymentState } from '../invoices/invoiceCalculations'
import type { Invoice } from '../invoices/invoiceTypes'
import type { ClientPayment } from '../finance/financeTypes'
import {
  projectPartners,
  type Project,
  type ProjectPartner,
} from '../projects/projectTypes'
import { dateInAppTimeZone, formatCurrency, formatDate as formatAppDate } from '../utils/formatting'
import './clients.css'

type Props = {
  initialClientId?: string | null
  onInitialClientOpened?: () => void
  onOpenProject: (projectId: string) => void
  onOpenInvoice?: (invoiceId: string) => void
}

type ClientFormValues = {
  contactName: string
  companyName: string
  email: string
  phone: string
  address: string
  type: Client['type']
  status: Client['status']
  source: Client['source']
  assignedPartner: ProjectPartner
  requirements: string
  internalNotes: string
  lastContactDate: string
  linkedProjectIds: string[]
  leadStage: LeadStage
  estimatedProjectValue: string
}

type ModalState =
  | { kind: 'form'; client?: Client }
  | { kind: 'archive'; client: Client }
  | { kind: 'delete'; client: Client }
  | { kind: 'communication'; client: Client }
  | { kind: 'follow-up'; client: Client }
  | null

type CommunicationValues = {
  date: string
  type: CommunicationType
  summary: string
  nextAction: string
  recordedBy: ProjectPartner
}

type FollowUpValues = {
  title: string
  date: string
  assignedPartner: ProjectPartner
}

const today = () => localDateString(new Date())

function localDateString(date: Date): string {
  return dateInAppTimeZone(date)
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
  return localDateString(date) === value ? date : null
}

function formatDate(value?: string): string {
  if (!value) return 'Not recorded'
  const date = parseLocalDate(value)
  return date ? formatAppDate(date) : 'Not recorded'
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : formatAppDate(date, { dateStyle: 'medium', timeStyle: 'short' })
}

function initialValues(client?: Client): ClientFormValues {
  if (!client) {
    return {
      contactName: '',
      companyName: '',
      email: '',
      phone: '',
      address: '',
      type: 'Individual',
      status: 'Lead',
      source: 'Other',
      assignedPartner: 'Jordan Miller',
      requirements: '',
      internalNotes: '',
      lastContactDate: '',
      linkedProjectIds: [],
      leadStage: 'New Lead',
      estimatedProjectValue: '',
    }
  }
  return {
    contactName: client.contactName,
    companyName: client.companyName ?? '',
    email: client.email ?? '',
    phone: client.phone ?? '',
    address: client.address ?? '',
    type: client.type,
    status: client.status,
    source: client.source,
    assignedPartner: client.assignedPartner,
    requirements: client.requirements,
    internalNotes: client.internalNotes,
    lastContactDate: client.lastContactDate ?? '',
    linkedProjectIds: [...client.linkedProjectIds],
    leadStage: client.leadStage,
    estimatedProjectValue: client.estimatedProjectValue === undefined ? '' : String(client.estimatedProjectValue),
  }
}

function parseClientInput(values: ClientFormValues): ClientInput {
  const value = values.estimatedProjectValue.trim()
  return {
    contactName: values.contactName.trim(),
    ...(values.companyName.trim() ? { companyName: values.companyName.trim() } : {}),
    ...(values.email.trim() ? { email: values.email.trim() } : {}),
    ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
    ...(values.address.trim() ? { address: values.address.trim() } : {}),
    type: values.type,
    status: values.status,
    source: values.source,
    assignedPartner: values.assignedPartner,
    requirements: values.requirements.trim(),
    internalNotes: values.internalNotes.trim(),
    linkedProjectIds: values.linkedProjectIds,
    ...(values.lastContactDate ? { lastContactDate: values.lastContactDate } : {}),
    leadStage: values.leadStage,
    ...(value ? { estimatedProjectValue: Number(value) } : {}),
  }
}

function validateClientForm(values: ClientFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!values.contactName.trim()) errors.contactName = 'Enter a contact name.'
  else if (values.contactName.trim().length > 120) errors.contactName = 'Contact name must be 120 characters or fewer.'
  if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }
  if (values.phone.trim()) {
    const digits = values.phone.replace(/\D/g, '')
    if (!/^\+?[0-9\s().-]+$/.test(values.phone.trim()) || digits.length < 7 || digits.length > 15) {
      errors.phone = 'Enter a valid phone number with 7 to 15 digits.'
    }
  }
  if (values.lastContactDate && !parseLocalDate(values.lastContactDate)) errors.lastContactDate = 'Enter a valid contact date.'
  if (values.estimatedProjectValue.trim()) {
    const estimate = Number(values.estimatedProjectValue)
    if (!Number.isFinite(estimate) || estimate < 0 || estimate > 100_000_000) {
      errors.estimatedProjectValue = 'Enter an estimate from 0 to 100,000,000.'
    }
  }
  return errors
}

function findDuplicateClients(clients: Client[], email: string, phone: string, exceptId?: string): Client[] {
  const normalizePhone = (value: string) => value.replace(/\D/g, '')
  const normalizedEmail = email.trim().toLocaleLowerCase()
  const normalizedPhone = normalizePhone(phone)
  if (!normalizedEmail && !normalizedPhone) return []
  return clients.filter((client) => (
    client.id !== exceptId
    && ((normalizedEmail && client.email?.trim().toLocaleLowerCase() === normalizedEmail)
      || (normalizedPhone && client.phone && normalizePhone(client.phone) === normalizedPhone))
  ))
}

function useDialogKeyboard(onCancel: () => void) {
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = document.querySelector<HTMLElement>('.client-modal')
    if (!dialog) return
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancelRef.current()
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
  }, [])
}

function ClientForm({
  client,
  clients,
  projects,
  onCancel,
  onSave,
}: {
  client?: Client
  clients: Client[]
  projects: Project[]
  onCancel: () => void
  onSave: (input: ClientInput) => Promise<boolean>
}) {
  const [values, setValues] = useState(() => initialValues(client))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const duplicateMatches = useMemo(() => findDuplicateClients(clients, values.email, values.phone, client?.id), [clients, values.email, values.phone, client?.id])
  useDialogKeyboard(onCancel)

  const setField = (field: keyof ClientFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setDuplicateConfirmed(false)
    setSaveError('')
  }
  const fieldError = (key: keyof ClientFormValues) => errors[key] && <small className="client-field-error" role="alert">{errors[key]}</small>

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    const nextErrors = validateClientForm(values)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    if (duplicateMatches.length && !duplicateConfirmed) return
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(parseClientInput(values))) setSaveError('This client could not be saved. Please try again.')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'This client could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="client-modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="client-form-title" aria-modal="true" className="client-modal" role="dialog" tabIndex={-1}>
        <header className="client-modal-header">
          <div><p className="eyebrow">CLIENT CRM</p><h2 id="client-form-title">{client ? 'Edit client' : 'Add client'}</h2></div>
          <button aria-label="Close client form" className="client-close-button" disabled={saving} onClick={onCancel} type="button">×</button>
        </header>
        <form className="client-form" onSubmit={submit} noValidate>
          <label className="client-field" htmlFor="client-contact-name"><span>Contact name <b aria-hidden="true">*</b></span><input autoComplete="name" data-autofocus="true" id="client-contact-name" maxLength={120} onChange={(e) => setField('contactName', e.target.value)} value={values.contactName} aria-invalid={Boolean(errors.contactName)} />{fieldError('contactName')}</label>
          <label className="client-field" htmlFor="client-company"><span>Company / organization</span><input autoComplete="organization" id="client-company" onChange={(e) => setField('companyName', e.target.value)} value={values.companyName} /></label>
          <label className="client-field" htmlFor="client-email"><span>Email</span><input autoComplete="email" id="client-email" onChange={(e) => setField('email', e.target.value)} type="email" value={values.email} aria-invalid={Boolean(errors.email)} />{fieldError('email')}</label>
          <label className="client-field" htmlFor="client-phone"><span>Phone</span><input autoComplete="tel" id="client-phone" onChange={(e) => setField('phone', e.target.value)} type="tel" value={values.phone} aria-invalid={Boolean(errors.phone)} />{fieldError('phone')}</label>
          <label className="client-field client-field-wide" htmlFor="client-address"><span>Business address</span><input autoComplete="street-address" id="client-address" onChange={(e) => setField('address', e.target.value)} value={values.address} /></label>
          <label className="client-field client-field-wide" htmlFor="client-projects"><span>Linked projects</span><select id="client-projects" multiple onChange={(e) => { const linkedProjectIds = Array.from(e.currentTarget.selectedOptions, (option) => option.value); setValues((current) => ({ ...current, linkedProjectIds })); setSaveError('') }} value={values.linkedProjectIds}>{projects.filter((project) => !project.archivedAt || values.linkedProjectIds.includes(project.id)).map((project) => <option key={project.id} value={project.id}>{project.name}{project.archivedAt ? ' · Archived' : ''}</option>)}</select><small>Hold Ctrl/⌘ to select multiple projects. Existing project records are linked by ID; projects are not copied.</small></label>
          <label className="client-field" htmlFor="client-type"><span>Client type</span><select id="client-type" onChange={(e) => setField('type', e.target.value)} value={values.type}>{clientTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="client-field" htmlFor="client-status"><span>Status</span><select disabled={client?.status === 'Archived'} id="client-status" onChange={(e) => setField('status', e.target.value)} value={values.status}>{clientStatuses.filter((status) => status !== 'Archived').map((status) => <option key={status}>{status}</option>)}{client?.status === 'Archived' && <option>Archived</option>}</select></label>
          <label className="client-field" htmlFor="client-source"><span>Source</span><select id="client-source" onChange={(e) => setField('source', e.target.value)} value={values.source}>{clientSources.map((source) => <option key={source}>{source}</option>)}</select></label>
          <label className="client-field" htmlFor="client-partner"><span>Assigned partner</span><select id="client-partner" onChange={(e) => setField('assignedPartner', e.target.value)} value={values.assignedPartner}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
          <label className="client-field" htmlFor="client-last-contact"><span>Last contact</span><input id="client-last-contact" onChange={(e) => setField('lastContactDate', e.target.value)} type="date" value={values.lastContactDate} aria-invalid={Boolean(errors.lastContactDate)} />{fieldError('lastContactDate')}</label>
          <label className="client-field" htmlFor="client-stage"><span>Lead pipeline stage</span><select id="client-stage" onChange={(e) => setField('leadStage', e.target.value)} value={values.leadStage}>{leadStages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>
          <label className="client-field" htmlFor="client-estimate"><span>Estimated project value</span><input id="client-estimate" inputMode="decimal" onChange={(e) => setField('estimatedProjectValue', e.target.value)} placeholder="Optional" type="number" min="0" max="100000000" value={values.estimatedProjectValue} aria-invalid={Boolean(errors.estimatedProjectValue)} />{fieldError('estimatedProjectValue')}<small>Estimate only, not an agreed budget or received payment.</small></label>
          <label className="client-field client-field-wide" htmlFor="client-requirements"><span>Requirements</span><textarea id="client-requirements" onChange={(e) => setField('requirements', e.target.value)} rows={3} value={values.requirements} /></label>
          <label className="client-field client-field-wide" htmlFor="client-notes"><span>Internal notes</span><textarea id="client-notes" onChange={(e) => setField('internalNotes', e.target.value)} rows={3} value={values.internalNotes} /></label>
          {duplicateMatches.length > 0 && <div className="client-duplicate-warning client-field-wide" role="alert"><strong>Possible duplicate client</strong><p>A matching email or phone is already on file. Review these records before continuing:</p><ul>{duplicateMatches.map((match) => <li key={match.id}>{match.contactName}{match.companyName && ` · ${match.companyName}`} ({match.email ?? match.phone})</li>)}</ul><label><input checked={duplicateConfirmed} onChange={(e) => setDuplicateConfirmed(e.target.checked)} type="checkbox" /> I reviewed the possible match and still want to save this client.</label></div>}
          {saveError && <p className="client-save-error client-field-wide" role="alert">{saveError}</p>}
          <footer className="client-form-actions client-field-wide"><button className="client-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="client-primary-button" disabled={saving || (duplicateMatches.length > 0 && !duplicateConfirmed)} type="submit">{saving ? 'Saving…' : client ? 'Save changes' : 'Create client'}</button></footer>
        </form>
      </section>
    </div>
  )
}

function SimpleClientDialog({
  title,
  client,
  onCancel,
  children,
}: {
  title: string
  client: Client
  onCancel: () => void
  children: ReactNode
}) {
  useDialogKeyboard(onCancel)
  return (
    <div className="client-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="client-dialog-title" aria-modal="true" className="client-modal client-small-modal" role="dialog" tabIndex={-1}>
        <header className="client-modal-header"><div><p className="eyebrow">{client.contactName}</p><h2 id="client-dialog-title">{title}</h2></div><button aria-label="Close dialog" className="client-close-button" onClick={onCancel} type="button">×</button></header>
        {children}
      </section>
    </div>
  )
}

function ConfirmationDialog({
  client,
  action,
  onCancel,
  onConfirm,
}: {
  client: Client
  action: 'archive' | 'delete'
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <SimpleClientDialog client={client} onCancel={onCancel} title={action === 'archive' ? 'Archive this client?' : 'Delete this client?'}>
      <div className="client-confirmation-content">
        <p>{action === 'archive'
          ? 'This client will be removed from the active CRM list. Linked project records and calendar events will be preserved. You can restore the client later.'
          : 'This permanently removes the CRM client record. Linked project records and calendar events will not be deleted, but their client profile link will no longer be available.'}</p>
        <footer className="client-form-actions"><button className="client-secondary-button" onClick={onCancel}>Cancel</button><button className={action === 'delete' ? 'client-danger-button' : 'client-primary-button'} onClick={onConfirm}>{action === 'delete' ? 'Delete client' : 'Archive client'}</button></footer>
      </div>
    </SimpleClientDialog>
  )
}

function CommunicationForm({ client, onCancel, onSave }: { client: Client; onCancel: () => void; onSave: (values: CommunicationValues) => Promise<boolean> }) {
  const [values, setValues] = useState<CommunicationValues>({ date: today(), type: 'Meeting', summary: '', nextAction: '', recordedBy: 'Jordan Miller' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  useDialogKeyboard(onCancel)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    if (!values.summary.trim()) { setError('Add a short summary of the interaction.'); return }
    if (!parseLocalDate(values.date)) { setError('Enter a valid interaction date.'); return }
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(values)) setError('This interaction could not be saved. Please try again.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This interaction could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <SimpleClientDialog client={client} onCancel={onCancel} title="Record an interaction">
      <form className="client-small-form" onSubmit={submit}>
        <label className="client-field" htmlFor="communication-date"><span>Date</span><input id="communication-date" onChange={(e) => setValues((current) => ({ ...current, date: e.target.value }))} type="date" value={values.date} /></label>
        <label className="client-field" htmlFor="communication-type"><span>Type</span><select id="communication-type" onChange={(e) => setValues((current) => ({ ...current, type: e.target.value as CommunicationType }))} value={values.type}>{communicationTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label className="client-field" htmlFor="communication-summary"><span>Summary <b aria-hidden="true">*</b></span><textarea data-autofocus="true" id="communication-summary" onChange={(e) => setValues((current) => ({ ...current, summary: e.target.value }))} rows={3} value={values.summary} /></label>
        <label className="client-field" htmlFor="communication-action"><span>Next action</span><textarea id="communication-action" onChange={(e) => setValues((current) => ({ ...current, nextAction: e.target.value }))} rows={2} value={values.nextAction} /></label>
        <label className="client-field" htmlFor="communication-partner"><span>Recorded by</span><select id="communication-partner" onChange={(e) => setValues((current) => ({ ...current, recordedBy: e.target.value as ProjectPartner }))} value={values.recordedBy}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
        {error && <p className="client-field-error" role="alert">{error}</p>}
        <footer className="client-form-actions"><button className="client-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="client-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save interaction'}</button></footer>
      </form>
    </SimpleClientDialog>
  )
}

function FollowUpForm({ client, onCancel, onSave }: { client: Client; onCancel: () => void; onSave: (values: FollowUpValues) => Promise<boolean> }) {
  const [values, setValues] = useState<FollowUpValues>({ title: `Follow up with ${client.contactName}`, date: today(), assignedPartner: client.assignedPartner })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  useDialogKeyboard(onCancel)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    if (!values.title.trim()) { setError('Enter a follow-up title.'); return }
    if (!parseLocalDate(values.date)) { setError('Enter a valid follow-up date.'); return }
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(values)) setError('This follow-up could not be saved. Please try again.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This follow-up could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <SimpleClientDialog client={client} onCancel={onCancel} title="Schedule a follow-up">
      <form className="client-small-form" onSubmit={submit}>
        <label className="client-field" htmlFor="followup-title"><span>Next action</span><input data-autofocus="true" id="followup-title" onChange={(e) => setValues((current) => ({ ...current, title: e.target.value }))} value={values.title} /></label>
        <label className="client-field" htmlFor="followup-date"><span>Follow-up date</span><input id="followup-date" onChange={(e) => setValues((current) => ({ ...current, date: e.target.value }))} type="date" value={values.date} /></label>
        <label className="client-field" htmlFor="followup-partner"><span>Assigned partner</span><select id="followup-partner" onChange={(e) => setValues((current) => ({ ...current, assignedPartner: e.target.value as ProjectPartner }))} value={values.assignedPartner}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
        <p className="client-inline-note">This follow-up will also appear as a client follow-up event in Calendar. No message is sent automatically.</p>
        {error && <p className="client-field-error" role="alert">{error}</p>}
        <footer className="client-form-actions"><button className="client-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="client-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : 'Create follow-up'}</button></footer>
      </form>
    </SimpleClientDialog>
  )
}

function StatusBadge({ status }: { status: Client['status'] }) {
  return <span className={`client-status-badge client-status-${status.toLowerCase()}`}><i aria-hidden="true" />{status}</span>
}

function ClientProfile({
  client,
  projects,
  invoices: allInvoices,
  payments: allPayments,
  onBack,
  onEdit,
  onArchive,
  onDelete,
  onRestore,
  onOpenProject,
  onOpenInvoice,
  onStageChange,
  onAddCommunication,
  onAddFollowUp,
  onCompleteFollowUp,
}: {
  client: Client
  projects: Project[]
  invoices: Invoice[]
  payments: ClientPayment[]
  onBack: () => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
  onRestore: () => void
  onOpenProject: (id: string) => void
  onOpenInvoice?: (id: string) => void
  onStageChange: (stage: LeadStage) => void
  onAddCommunication: () => void
  onAddFollowUp: () => void
  onCompleteFollowUp: (id: string) => void
}) {
  const clientProjects = client.linkedProjectIds
    .map((id) => projects.find((project) => project.id === id))
    .filter((project): project is Project => Boolean(project))
  const activeProjects = clientProjects.filter((project) => !project.archivedAt && project.status !== 'Completed')
  const pendingFollowUps = client.followUps.filter((followUp) => !followUp.completed).sort((a, b) => a.date.localeCompare(b.date))
  const invoices = allInvoices.filter((invoice) => (
    invoice.clientId === client.id || client.linkedInvoiceIds.includes(invoice.id)
  ))
  const invoiceStates = invoices.map((invoice) => withInvoicePaymentState(invoice, allPayments, today()))
  const invoiceReceivables = invoiceStates
    .filter((invoice) => invoice.status !== 'Draft' && invoice.status !== 'Void')
    .reduce((totals, invoice) => {
      const current = totals[invoice.currency]
      current.invoicedMinor += invoice.totalMinor
      current.paidMinor += invoice.amountPaidMinor
      current.outstandingMinor += invoice.balanceMinor
      return totals
    }, {
      INR: { invoicedMinor: 0, paidMinor: 0, outstandingMinor: 0 },
      USD: { invoicedMinor: 0, paidMinor: 0, outstandingMinor: 0 },
    })

  return (
    <div className="client-profile">
      <button className="client-back-button" onClick={onBack}><span aria-hidden="true">←</span> All clients</button>
      <header className="client-profile-header">
        <div className="client-profile-heading">
          <span className="client-avatar large">{client.contactName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span>
          <div><div className="client-profile-name-row"><h1>{client.contactName}</h1><StatusBadge status={client.status} /></div><p>{client.companyName || client.type}{client.companyName && client.type === 'Individual' ? ' · Individual' : ''}</p><small>Client since {formatDate(client.dateAdded)}</small></div>
        </div>
        <div className="client-profile-actions">
          {client.status === 'Archived' ? <button className="client-secondary-button" onClick={onRestore}>Restore client</button> : <><button className="client-secondary-button" onClick={onEdit}>Edit client</button><button className="client-secondary-button" onClick={onArchive}>Archive</button></>}
          <button className="client-danger-button" onClick={onDelete}>Delete</button>
        </div>
      </header>

      <section className="client-profile-stats">
        <article><span>Active projects</span><strong>{activeProjects.length}</strong></article>
        <article><span>Pipeline stage</span><strong>{client.leadStage}</strong></article>
        <article><span>Last contact</span><strong>{formatDate(client.lastContactDate)}</strong></article>
        <article><span>Next follow-up</span><strong>{formatDate(client.nextFollowUpDate)}</strong></article>
      </section>

      <div className="client-profile-grid">
        <div className="client-profile-main">
          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Contact &amp; client details</h2><p>Assigned to {client.assignedPartner} · Source: {client.source}</p></div></div>
            <dl className="client-contact-grid">
              <div><dt>Email</dt><dd>{client.email ? <a href={`mailto:${client.email}`}>{client.email}</a> : 'Not provided'}</dd></div>
              <div><dt>Phone</dt><dd>{client.phone ? <a href={`tel:${client.phone}`}>{client.phone}</a> : 'Not provided'}</dd></div>
              <div><dt>Client type</dt><dd>{client.type}</dd></div>
              <div><dt>Company</dt><dd>{client.companyName || 'Not provided'}</dd></div>
              <div className="client-contact-wide"><dt>Business address</dt><dd>{client.address || 'Not provided'}</dd></div>
            </dl>
          </section>

          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Lead pipeline</h2><p>Stage updated {formatTimestamp(client.lastStageChangedAt)}</p></div></div>
            <ol aria-label="Lead pipeline stages" className="client-pipeline">
              {leadStages.map((stage, index) => <li className={leadStages.indexOf(client.leadStage) >= index ? 'reached' : ''} key={stage}><span>{index + 1}</span><small>{stage}</small></li>)}
            </ol>
            <div className="client-stage-row"><label htmlFor="client-pipeline-stage">Update stage</label><select disabled={client.status === 'Archived'} id="client-pipeline-stage" onChange={(event) => onStageChange(event.target.value as LeadStage)} value={client.leadStage}>{leadStages.map((stage) => <option key={stage}>{stage}</option>)}</select></div>
            {client.estimatedProjectValue !== undefined && <p className="client-estimate-note">Estimated value: <strong>{formatCurrency(client.estimatedProjectValue, client.currency ?? 'USD')}</strong> <span>Estimate only—not an agreed project budget or payment.</span></p>}
          </section>

          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Linked projects</h2><p>{clientProjects.length} project record{clientProjects.length === 1 ? '' : 's'} linked by project ID</p></div></div>
            {clientProjects.length ? <div className="client-project-list">{clientProjects.map((project) => <article className="client-project-row" key={project.id}><div><strong>{project.name}</strong><small>{project.category}{project.archivedAt ? ' · Archived' : ''}</small></div><span className={`client-project-status ${project.status.toLowerCase().replace(/\s+/g, '-')}`}>{project.status}</span><button aria-label={`Open ${project.name} project`} onClick={() => onOpenProject(project.id)}>Open project <span aria-hidden="true">→</span></button></article>)}</div> : <p className="client-empty-message">No project records are linked to this client yet.</p>}
          </section>

          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Requirements &amp; internal notes</h2><p>Private workspace information</p></div></div>
            <div className="client-notes-grid"><div><h3>Requirements</h3><p>{client.requirements || 'No requirements recorded.'}</p></div><div><h3>Internal notes</h3><p>{client.internalNotes || 'No internal notes.'}</p></div></div>
          </section>

          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Communication history</h2><p>Manually recorded interactions · No messages are sent or synchronized</p></div><button className="client-small-primary" disabled={client.status === 'Archived'} onClick={onAddCommunication}>＋ Record interaction</button></div>
            {client.communications.length ? <ol className="client-timeline">{client.communications.map((entry) => <li key={entry.id}><span className="client-timeline-mark" /><div><header><strong>{entry.type}</strong><time>{formatDate(entry.date)}</time></header><p>{entry.summary}</p>{entry.nextAction && <small>Next action: {entry.nextAction}</small>}<small>Recorded by {entry.recordedBy}</small></div></li>)}</ol> : <p className="client-empty-message">No interactions have been recorded.</p>}
          </section>
        </div>

        <aside className="client-profile-aside">
          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Follow-ups</h2><p>Calendar-linked reminders</p></div><button className="client-small-primary" disabled={client.status === 'Archived'} onClick={onAddFollowUp}>＋ Add</button></div>
            {pendingFollowUps.length ? <ul className="client-followup-list">{pendingFollowUps.map((followUp) => <li key={followUp.id}><div><strong>{followUp.title}</strong><small>{formatDate(followUp.date)} · {followUp.assignedPartner}</small><small className={followUp.date < today() ? 'client-overdue-label' : ''}>{followUp.date < today() ? 'Overdue' : followUp.date === today() ? 'Due today' : 'Upcoming'} · In Calendar</small></div><button aria-label={`Complete follow-up ${followUp.title}`} className="client-complete-followup" onClick={() => onCompleteFollowUp(followUp.id)}>Complete</button></li>)}</ul> : <p className="client-empty-message">No open follow-ups. Add one to schedule it in Calendar.</p>}
            {client.followUps.some((followUp) => followUp.completed) && <details className="client-completed-followups"><summary>Completed follow-ups ({client.followUps.filter((followUp) => followUp.completed).length})</summary><ul>{client.followUps.filter((followUp) => followUp.completed).map((followUp) => <li key={followUp.id}><span>{followUp.title}</span><small>{formatDate(followUp.date)} · Completed</small></li>)}</ul></details>}
          </section>
          <section className="panel client-detail-panel">
            <div className="client-section-heading"><div><h2>Quotations &amp; invoices</h2><p>Linked invoice records · {formatMinorUnits(invoiceReceivables.INR.paidMinor, 'INR')} received of {formatMinorUnits(invoiceReceivables.INR.invoicedMinor, 'INR')} · {formatMinorUnits(invoiceReceivables.INR.outstandingMinor, 'INR')} outstanding{invoiceReceivables.USD.invoicedMinor > 0 ? ` · Legacy USD: ${formatMinorUnits(invoiceReceivables.USD.paidMinor, 'USD')} received of ${formatMinorUnits(invoiceReceivables.USD.invoicedMinor, 'USD')} · ${formatMinorUnits(invoiceReceivables.USD.outstandingMinor, 'USD')} outstanding` : ''}</p></div></div>
            {invoiceStates.length ? <ul className="client-followup-list">{invoiceStates.map((invoice) => <li key={invoice.id}><div><strong>{invoice.invoiceNumber}</strong><small>{formatDate(invoice.issueDate)} · {invoice.status}</small><small>{formatMinorUnits(invoice.balanceMinor, invoice.currency)} outstanding of {formatMinorUnits(invoice.totalMinor, invoice.currency)}</small></div><button aria-label={`Open invoice ${invoice.invoiceNumber}`} className="client-complete-followup" onClick={() => onOpenInvoice?.(invoice.id)}>View</button></li>)}</ul> : <p className="client-empty-message">No linked invoice records are available for this client.</p>}
          </section>
          <section className="panel client-detail-panel client-activity-panel">
            <div className="client-section-heading"><div><h2>Recent activity</h2><p>CRM record updates</p></div></div>
            <ul><li>Client record added <time>{formatDate(client.dateAdded)}</time></li><li>Pipeline stage: {client.leadStage}<time>{formatTimestamp(client.lastStageChangedAt)}</time></li>{client.updatedAt !== client.createdAt && <li>Last updated<time>{formatTimestamp(client.updatedAt)}</time></li>}</ul>
          </section>
        </aside>
      </div>
    </div>
  )
}

function ClientRow({ client, projectCount, onOpen }: { client: Client; projectCount: number; onOpen: () => void }) {
  return (
    <tr>
      <td><button className="client-table-name" onClick={onOpen}><span className="client-avatar">{client.contactName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><span><strong>{client.contactName}</strong><small>{client.companyName || client.type}</small></span></button></td>
      <td><span className="client-table-contact">{client.email || '—'}<small>{client.phone || '—'}</small></span></td>
      <td><StatusBadge status={client.status} /></td>
      <td><span className="client-table-partner">{client.assignedPartner.split(' ')[0]}</span></td>
      <td>{projectCount}</td>
      <td>{formatDate(client.lastContactDate)}</td>
      <td>{formatDate(client.nextFollowUpDate)}</td>
      <td><button className="client-row-action" aria-label={`Open ${client.contactName} profile`} onClick={onOpen}>View <span aria-hidden="true">→</span></button></td>
    </tr>
  )
}

export default function ClientsPage({ initialClientId, onInitialClientOpened, onOpenProject, onOpenInvoice }: Props) {
  const [clients, setClients] = useState<Client[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [partnerFilter, setPartnerFilter] = useState('All partners')
  const [sourceFilter, setSourceFilter] = useState('All sources')
  const [sort, setSort] = useState<ClientSort>('newest')
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalState>(null)
  const [notice, setNotice] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase()

  const refresh = useCallback(async () => {
    try {
      const [loadedClients, loadedProjects, loadedInvoices, loadedPayments] = await Promise.all([
        listRecords<Client>('clients'),
        listRecords<Project>('projects'),
        listRecords<Invoice>('invoices'),
        listRecords<ClientPayment>('payments'),
      ])
      setClients(loadedClients)
      setProjects(loadedProjects)
      setInvoices(loadedInvoices)
      setPayments(loadedPayments)
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not load client records.')
      return false
    } finally {
      setLoading(false)
    }
  }, [])
  useWorkspaceDataRefresh(refresh, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh client records.'))
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!initialClientId || loading) return
    if (clients.some((client) => client.id === initialClientId)) setSelectedClientId(initialClientId)
    onInitialClientOpened?.()
  }, [initialClientId, onInitialClientOpened, clients, loading])
  const selectedClient = clients.find((client) => client.id === selectedClientId)
  const activeClients = clients.filter((client) => client.status === 'Active')
  const newEnquiries = clients.filter((client) => client.status !== 'Archived' && ['Lead', 'Prospect'].includes(client.status)).length
  const followUpsDue = clients.reduce((count, client) => (
    count + (client.status === 'Archived' ? 0 : client.followUps.filter((followUp) => !followUp.completed && followUp.date <= today()).length)
  ), 0)
  const clientsWithActiveProjects = clients.filter((client) => client.linkedProjectIds.some((id) => projects.some((project) => project.id === id && !project.archivedAt && project.status !== 'Completed'))).length
  const stageCounts = leadStages.map((stage) => ({
    stage,
    count: clients.filter((client) => client.status !== 'Archived' && client.leadStage === stage).length,
  }))
  const maxStageCount = Math.max(1, ...stageCounts.map((entry) => entry.count))

  const filteredClients = useMemo(() => {
    const filtered = clients.filter((client) => {
      const searchable = `${client.contactName} ${client.companyName ?? ''} ${client.email ?? ''} ${client.phone ?? ''}`.toLocaleLowerCase()
      if (normalizedQuery && !searchable.includes(normalizedQuery)) return false
      if (statusFilter !== 'All statuses' && client.status !== statusFilter) return false
      if (partnerFilter !== 'All partners' && client.assignedPartner !== partnerFilter) return false
      if (sourceFilter !== 'All sources' && client.source !== sourceFilter) return false
      return true
    })
    return filtered.sort((a, b) => {
      if (sort === 'name') return a.contactName.localeCompare(b.contactName)
      if (sort === 'lastContact') return (b.lastContactDate ?? '').localeCompare(a.lastContactDate ?? '') || a.contactName.localeCompare(b.contactName)
      if (sort === 'nextFollowUp') return (a.nextFollowUpDate ?? '9999-12-31').localeCompare(b.nextFollowUpDate ?? '9999-12-31') || a.contactName.localeCompare(b.contactName)
      return b.dateAdded.localeCompare(a.dateAdded) || a.contactName.localeCompare(b.contactName)
    })
  }, [clients, normalizedQuery, statusFilter, partnerFilter, sourceFilter, sort])

  const openClient = (clientId: string) => {
    setSelectedClientId(clientId)
    setNotice('')
  }
  const saveClient = async (input: ClientInput): Promise<boolean> => {
    if (modal?.kind !== 'form') return false
    const timestamp = new Date().toISOString()
    try {
      if (modal.client) {
        const updated = await updateRecord<Client>('clients', modal.client.id, {
          ...modal.client,
          ...input,
          lastStageChangedAt: input.leadStage === modal.client.leadStage ? modal.client.lastStageChangedAt : timestamp,
          updatedAt: timestamp,
        })
        setClients((current) => current.map((client) => client.id === updated.id ? updated : client))
        setSelectedClientId(updated.id)
        setNotice('Client changes saved.')
      } else {
        const created = await createRecord<Client>('clients', {
          ...input,
          dateAdded: today(),
          linkedQuotationIds: [],
          linkedInvoiceIds: [],
          communications: [],
          followUps: [],
          lastStageChangedAt: timestamp,
        })
        setClients((current) => [created, ...current])
        setSelectedClientId(created.id)
        setNotice('Client added.')
      }
      setModal(null)
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this client.')
      return false
    }
  }
  const archiveClient = async () => {
    if (modal?.kind !== 'archive') return
    try {
      await updateRecord<Client>('clients', modal.client.id, {
        ...modal.client,
        archivedFromStatus: modal.client.status,
        status: 'Archived',
        updatedAt: new Date().toISOString(),
      })
      await refresh()
      setNotice('Client archived. Linked projects and calendar events are unchanged.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not archive this client.')
    }
    setModal(null)
  }
  const restoreClient = async (client: Client) => {
    try {
      const { archivedFromStatus, ...restored } = client
      await updateRecord<Client>('clients', client.id, {
        ...restored,
        status: archivedFromStatus ?? 'Inactive',
        updatedAt: new Date().toISOString(),
      })
      await refresh()
      setNotice('Client restored to the CRM.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not restore this client.')
    }
  }
  const removeClient = async () => {
    if (modal?.kind !== 'delete') return
    try {
      await deleteRecord('clients', modal.client.id)
      setSelectedClientId(null)
      setClients((current) => current.filter((client) => client.id !== modal.client.id))
      setNotice('Client deleted. Related projects and calendar events were not deleted.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not delete this client.')
    }
    setModal(null)
  }
  const saveCommunication = async (values: CommunicationValues): Promise<boolean> => {
    if (modal?.kind !== 'communication') return false
    const entry: ClientCommunication = { ...values, summary: values.summary.trim(), nextAction: values.nextAction.trim(), id: `communication-${crypto.randomUUID()}`, createdAt: new Date().toISOString() }
    try {
      const updated = await updateRecord<Client>('clients', modal.client.id, {
        ...modal.client,
        communications: [entry, ...modal.client.communications],
        lastContactDate: values.date,
        updatedAt: new Date().toISOString(),
      })
      setClients((current) => current.map((client) => client.id === updated.id ? updated : client))
      setNotice('Interaction recorded.')
      setModal(null)
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not record this interaction.')
      return false
    }
  }
  const saveFollowUp = async (values: FollowUpValues): Promise<boolean> => {
    if (modal?.kind !== 'follow-up') return false
    const timestamp = new Date().toISOString()
    const eventInput: CalendarEventInput = {
      title: values.title.trim(),
      description: `Client follow-up · ${modal.client.contactName}`,
      category: 'Client follow-up',
      startDate: values.date,
      startTime: '',
      endDate: values.date,
      endTime: '',
      allDay: true,
      relatedClientId: modal.client.id,
      assignedPartner: values.assignedPartner,
      status: 'Scheduled',
      reminder: 'None',
    }
    let eventId: string | undefined
    try {
      const event = await createRecord<CalendarEventInput & { id: string }>('calendar-events', eventInput)
      eventId = event.id
      const followUp: ClientFollowUp = {
        ...values,
        title: values.title.trim(),
        id: `follow-up-${crypto.randomUUID()}`,
        calendarEventId: event.id,
        completed: false,
        createdAt: timestamp,
      }
      const followUps = [followUp, ...modal.client.followUps]
      const updated = await updateRecord<Client>('clients', modal.client.id, {
        ...modal.client,
        followUps,
        nextFollowUpDate: followUps.filter((item) => !item.completed).map((item) => item.date).sort()[0],
        updatedAt: timestamp,
      })
      setClients((current) => current.map((client) => client.id === updated.id ? updated : client))
      setNotice('Follow-up scheduled and added to Calendar.')
      setModal(null)
      return true
    } catch (cause) {
      if (eventId) {
        try { await deleteRecord('calendar-events', eventId) } catch { setNotice('The follow-up could not be saved and its calendar event needs cleanup.') }
      }
      setNotice(cause instanceof Error ? cause.message : 'Could not schedule this follow-up.')
      return false
    }
  }
  const markFollowUpComplete = async (followUpId: string) => {
    if (!selectedClient) return
    const followUp = selectedClient.followUps.find((item) => item.id === followUpId)
    if (!followUp || followUp.completed) {
      setNotice('This follow-up could not be completed because its record has changed.')
      return
    }
    try {
      const timestamp = new Date().toISOString()
      const followUps = selectedClient.followUps.map((item) => item.id === followUpId ? { ...item, completed: true, completedAt: timestamp } : item)
      const updated = await updateRecord<Client>('clients', selectedClient.id, {
        ...selectedClient,
        followUps,
        nextFollowUpDate: followUps.filter((item) => !item.completed).map((item) => item.date).sort()[0],
        updatedAt: timestamp,
      })
      if (followUp.calendarEventId) {
        const event = await listRecords<CalendarEventInput & { id: string; createdAt: string; updatedAt: string }>('calendar-events')
          .then((events) => events.find((item) => item.id === followUp.calendarEventId))
        if (event) await updateRecord('calendar-events', event.id, { ...event, status: 'Completed' })
      }
      setClients((current) => current.map((client) => client.id === updated.id ? updated : client))
      setNotice('Follow-up completed. Its Calendar event was marked complete.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not complete this follow-up.')
    }
  }
  const changeStage = async (stage: LeadStage) => {
    if (!selectedClient) {
      setNotice('The pipeline stage could not be updated.')
      return
    }
    try {
      const timestamp = new Date().toISOString()
      const updated = await updateRecord<Client>('clients', selectedClient.id, {
        ...selectedClient,
        leadStage: stage,
        lastStageChangedAt: timestamp,
        updatedAt: timestamp,
      })
      setClients((current) => current.map((client) => client.id === updated.id ? updated : client))
      setNotice(`Pipeline stage updated to ${stage}.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'The pipeline stage could not be updated.')
    }
  }
  const clientForModal = modal && modal.kind !== 'form' ? modal.client : undefined

  if (selectedClient) {
    return (
      <div className="page-content clients-page">
        <div className="clients-demo-note"><span className="demo-indicator" /> Client records are stored in the workspace database.</div>
        {notice && <div className="client-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
        <ClientProfile
          client={selectedClient}
          invoices={invoices}
          payments={payments}
          onAddCommunication={() => setModal({ kind: 'communication', client: selectedClient })}
          onAddFollowUp={() => setModal({ kind: 'follow-up', client: selectedClient })}
          onArchive={() => setModal({ kind: 'archive', client: selectedClient })}
          onBack={() => { setSelectedClientId(null); setNotice('') }}
          onCompleteFollowUp={markFollowUpComplete}
          onDelete={() => setModal({ kind: 'delete', client: selectedClient })}
          onEdit={() => setModal({ kind: 'form', client: selectedClient })}
          onOpenProject={onOpenProject}
          onOpenInvoice={onOpenInvoice}
          onRestore={() => restoreClient(selectedClient)}
          onStageChange={changeStage}
          projects={projects}
        />
        {modal?.kind === 'form' && <ClientForm client={modal.client} clients={clients} onCancel={() => setModal(null)} onSave={saveClient} projects={projects} />}
        {(modal?.kind === 'archive' || modal?.kind === 'delete') && clientForModal && <ConfirmationDialog action={modal.kind} client={clientForModal} onCancel={() => setModal(null)} onConfirm={modal.kind === 'archive' ? archiveClient : removeClient} />}
        {modal?.kind === 'communication' && <CommunicationForm client={modal.client} onCancel={() => setModal(null)} onSave={saveCommunication} />}
        {modal?.kind === 'follow-up' && <FollowUpForm client={modal.client} onCancel={() => setModal(null)} onSave={saveFollowUp} />}
      </div>
    )
  }

  return (
    <div className="page-content clients-page">
      <div className="clients-demo-note"><span className="demo-indicator" /> Client records are stored in the workspace database.</div>
      {notice && <div className="client-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
      {loading && <p role="status">Loading client records…</p>}
      <header className="clients-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Clients &amp; CRM</h1><p className="clients-subtitle">Keep client relationships, enquiries, and next steps in one place.</p></div>
        <button className="client-primary-button" onClick={() => setModal({ kind: 'form' })}><span aria-hidden="true">＋</span> Add client</button>
      </header>

      <section aria-label="Client summary" className="client-summary-grid">
        <article><span>Total clients</span><strong>{clients.length}</strong><small>Including archived profiles</small></article>
        <article><span>Active clients</span><strong>{activeClients.length}</strong><small>Profiles with Active status</small></article>
        <article><span>New enquiries</span><strong>{newEnquiries}</strong><small>Leads and prospects</small></article>
        <article><span>Follow-ups due</span><strong>{followUpsDue}</strong><small>Due today or overdue</small></article>
        <article><span>Clients with active projects</span><strong>{clientsWithActiveProjects}</strong><small>Linked by project record ID</small></article>
      </section>

      <section aria-labelledby="client-pipeline-heading" className="panel client-pipeline-overview">
        <div className="client-section-heading"><div><h2 id="client-pipeline-heading">Enquiry pipeline</h2><p>Current client count at each stage</p></div></div>
        <div className="client-pipeline-bars">{stageCounts.map(({ stage, count }) => <div className="client-pipeline-bar" key={stage}><div><span>{stage}</span><strong>{count}</strong></div><span className="client-pipeline-track"><i style={{ width: `${count ? Math.max(5, (count / maxStageCount) * 100) : 0}%` }} /></span></div>)}</div>
      </section>

      <section aria-label="Client directory" className="panel clients-directory">
        <div className="clients-directory-heading"><div><h2>Client directory</h2><p>{filteredClients.length} client{filteredClients.length === 1 ? '' : 's'}</p></div><label className="client-search"><span aria-hidden="true">⌕</span><span className="visually-hidden">Search clients by name, company, email, or phone</span><input onChange={(event) => setQuery(event.target.value)} placeholder="Search clients..." value={query} />{query && <button aria-label="Clear client search" onClick={() => setQuery('')} type="button">×</button>}</label></div>
        <div className="client-directory-filters">
          <label htmlFor="client-filter-status"><span className="visually-hidden">Filter by client status</span><select id="client-filter-status" onChange={(e) => setStatusFilter(e.target.value)} value={statusFilter}><option>All statuses</option>{clientStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
          <label htmlFor="client-filter-partner"><span className="visually-hidden">Filter by assigned partner</span><select id="client-filter-partner" onChange={(e) => setPartnerFilter(e.target.value)} value={partnerFilter}><option>All partners</option>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
          <label htmlFor="client-filter-source"><span className="visually-hidden">Filter by client source</span><select id="client-filter-source" onChange={(e) => setSourceFilter(e.target.value)} value={sourceFilter}><option>All sources</option>{clientSources.map((source) => <option key={source}>{source}</option>)}</select></label>
          <label className="client-sort-label" htmlFor="client-sort"><span>Sort by</span><select id="client-sort" onChange={(e) => setSort(e.target.value as ClientSort)} value={sort}><option value="newest">Newest</option><option value="name">Name</option><option value="lastContact">Last contact</option><option value="nextFollowUp">Next follow-up</option></select></label>
        </div>
        <div className="client-table-wrap">
          {filteredClients.length ? <table className="client-table"><thead><tr><th>Client</th><th>Contact</th><th>Status</th><th>Partner</th><th>Projects</th><th>Last contact</th><th>Next follow-up</th><th><span className="visually-hidden">Actions</span></th></tr></thead><tbody>{filteredClients.map((client) => <ClientRow client={client} key={client.id} onOpen={() => openClient(client.id)} projectCount={client.linkedProjectIds.length} />)}</tbody></table> : <div className="client-empty-state"><span className="client-empty-icon" aria-hidden="true">◎</span><h3>{clients.length ? 'No clients match these filters' : 'No clients yet'}</h3><p>{clients.length ? 'Try another search or clear the selected filters.' : 'Add a client to start tracking enquiries, conversations, projects, and follow-ups.'}</p>{clients.length ? <button className="client-secondary-button" onClick={() => { setQuery(''); setStatusFilter('All statuses'); setPartnerFilter('All partners'); setSourceFilter('All sources') }}>Clear filters</button> : <button className="client-primary-button" onClick={() => setModal({ kind: 'form' })}>＋ Add first client</button>}</div>}
        </div>
        <div className="client-mobile-cards">
          {filteredClients.map((client) => <article className="client-mobile-card" key={client.id}><button className="client-mobile-main" onClick={() => openClient(client.id)}><span className="client-avatar">{client.contactName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><span><strong>{client.contactName}</strong><small>{client.companyName || client.type}</small></span><StatusBadge status={client.status} /></button><div className="client-mobile-meta"><span>{client.email || 'No email'}</span><span>{client.assignedPartner}</span><span>{client.linkedProjectIds.length} projects</span></div><button className="client-mobile-open" onClick={() => openClient(client.id)}>View client details <span aria-hidden="true">→</span></button></article>)}
        </div>
      </section>

      {modal?.kind === 'form' && <ClientForm client={modal.client} clients={clients} onCancel={() => setModal(null)} onSave={saveClient} projects={projects} />}
      {(modal?.kind === 'archive' || modal?.kind === 'delete') && clientForModal && <ConfirmationDialog action={modal.kind} client={clientForModal} onCancel={() => setModal(null)} onConfirm={modal.kind === 'archive' ? archiveClient : removeClient} />}
      {modal?.kind === 'communication' && <CommunicationForm client={modal.client} onCancel={() => setModal(null)} onSave={saveCommunication} />}
      {modal?.kind === 'follow-up' && <FollowUpForm client={modal.client} onCancel={() => setModal(null)} onSave={saveFollowUp} />}
    </div>
  )
}
