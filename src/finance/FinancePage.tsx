import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import type { Client } from '../clients/clientTypes'
import { withInvoicePaymentState } from '../invoices/invoiceCalculations'
import type { Invoice } from '../invoices/invoiceTypes'
import { projectPartners, type Project, type ProjectPartner } from '../projects/projectTypes'
import { dateInAppTimeZone, formatCurrency, formatDate as formatAppDate } from '../utils/formatting'
import {
  availableRefundAmount,
  availableScheduleBalance,
  cashReceived,
  monthlyTotals,
  netCashFlow,
  projectFinanceSummaries,
  recordedExpenses,
  roundMoney,
  scheduleBalance,
  scheduleStatus,
  totalContractedValue,
  totalInvoicedAmount,
  outstandingInvoiceReceivables,
  validPayments,
} from './financeCalculations'
import {
  expenseCategories,
  paymentMethods,
  paymentScheduleKinds,
  type BusinessExpense,
  type BusinessExpenseInput,
  type ClientPayment,
  type ExpenseCategory,
  type FinanceAuditEntry,
  type PaymentInput,
  type PaymentMethod,
  type PaymentSchedule,
  type PaymentScheduleInput,
  type PaymentScheduleKind,
  type PaymentTransactionType,
} from './financeTypes'
import './finance.css'

type FinanceTab = 'Overview' | 'Payments' | 'Schedules' | 'Expenses'
type ModalState =
  | { kind: 'payment'; payment?: ClientPayment; schedule?: PaymentSchedule; refundOf?: ClientPayment; transactionType?: PaymentTransactionType }
  | { kind: 'payment-details'; payment: ClientPayment }
  | { kind: 'void-payment'; payment: ClientPayment }
  | { kind: 'schedule' }
  | { kind: 'cancel-schedule'; schedule: PaymentSchedule }
  | { kind: 'expense'; expense?: BusinessExpense }
  | { kind: 'archive-expense'; expense: BusinessExpense }
  | { kind: 'expense-details'; expense: BusinessExpense }
  | null

type PaymentFormValues = {
  projectId: string
  amount: string
  paymentDate: string
  method: PaymentMethod
  reference: string
  notes: string
  recordedBy: ProjectPartner
  scheduleId: string
  allocatedAmount: string
}

type ExpenseFormValues = {
  title: string
  description: string
  category: ExpenseCategory
  amount: string
  expenseDate: string
  method: PaymentMethod
  vendor: string
  receiptReference: string
  projectId: string
  recordedBy: ProjectPartner
  notes: string
}

function localDateString(date: Date): string {
  return dateInAppTimeZone(date)
}

function todayString(): string {
  return localDateString(new Date())
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
  return localDateString(date) === value ? date : null
}

function formatDate(value: string): string {
  const date = parseLocalDate(value)
  return date ? formatAppDate(date) : 'Not available'
}

function money(value: number, currency: 'INR' | 'USD' = 'INR'): string {
  return formatCurrency(value, currency)
}

function validateAmount(value: string): number | undefined {
  const amount = Number(value)
  if (!value.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return undefined
  if (Number(amount.toFixed(2)) !== amount) return undefined
  return roundMoney(amount)
}

function clientForProject(projectId: string, clients: Client[]): Client | undefined {
  return clients.find((client) => client.linkedProjectIds.includes(projectId))
}

function projectName(projectId: string, projects: Project[]): string {
  if (!projectId) return 'Business-wide'
  return projects.find((project) => project.id === projectId)?.name ?? 'Project unavailable'
}

function clientName(clientId: string, clients: Client[]): string {
  return clients.find((client) => client.id === clientId)?.contactName ?? 'Client unavailable'
}

function useFinanceDialog(onCancel: () => void) {
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = document.querySelector<HTMLElement>('.finance-modal')
    if (!dialog) return
    dialog.querySelector<HTMLElement>('input, select, textarea, button')?.focus()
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

function FinanceDialog({
  title,
  subtitle,
  onCancel,
  children,
}: {
  title: string
  subtitle: string
  onCancel: () => void
  children: ReactNode
}) {
  useFinanceDialog(onCancel)
  return (
    <div className="finance-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="finance-modal-title" aria-modal="true" className="finance-modal" role="dialog">
        <header className="finance-modal-header"><div><p className="eyebrow">{subtitle}</p><h2 id="finance-modal-title">{title}</h2></div><button aria-label="Close dialog" className="finance-close" onClick={onCancel} type="button">×</button></header>
        {children}
      </section>
    </div>
  )
}

function PaymentForm({
  payment,
  initialSchedule,
  refundOf,
  transactionType,
  projects,
  clients,
  schedules,
  payments,
  onCancel,
  onSave,
}: {
  payment?: ClientPayment
  initialSchedule?: PaymentSchedule
  refundOf?: ClientPayment
  transactionType: PaymentTransactionType
  projects: Project[]
  clients: Client[]
  schedules: PaymentSchedule[]
  payments: ClientPayment[]
  onCancel: () => void
  onSave: (input: PaymentInput, idempotencyKey?: string) => Promise<boolean>
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [values, setValues] = useState<PaymentFormValues>(() => payment ? {
    projectId: payment.projectId,
    amount: String(payment.amount),
    paymentDate: payment.paymentDate,
    method: payment.method,
    reference: payment.reference ?? '',
    notes: payment.notes ?? '',
    recordedBy: payment.recordedBy,
    scheduleId: payment.allocation?.scheduleId ?? '',
    allocatedAmount: payment.allocation ? String(payment.allocation.amount) : '',
  } : {
    projectId: refundOf?.projectId ?? initialSchedule?.projectId ?? '',
    amount: '',
    paymentDate: todayString(),
    method: 'Bank Transfer',
    reference: '',
    notes: '',
    recordedBy: 'Jordan Miller',
    scheduleId: initialSchedule?.id ?? '',
    allocatedAmount: '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const linkedProjects = projects.filter((project) => clients.some((client) => client.linkedProjectIds.includes(project.id)))
  const selectedProject = projects.find((project) => project.id === values.projectId)
  const client = refundOf
    ? clients.find((item) => item.id === refundOf.clientId)
    : selectedProject ? clientForProject(selectedProject.id, clients) : undefined
  const refundBalance = refundOf ? availableRefundAmount(refundOf, payments) : 0
  const availableSchedules = schedules.filter((schedule) => (
    schedule.projectId === values.projectId
    && !['Cancelled', 'Paid'].includes(scheduleStatus(schedule, payments, todayString()))
  ))
  const amount = validateAmount(values.amount)
  const allocation = validateAmount(values.allocatedAmount || values.amount)
  const balance = values.scheduleId
    ? availableScheduleBalance(values.scheduleId, payments, schedules) + (payment?.allocation?.scheduleId === values.scheduleId ? payment.allocation.amount : 0)
    : 0

  const setField = (field: keyof PaymentFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setSaveError('')
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    if ((!selectedProject || !client) && !refundOf) nextErrors.projectId = 'Select a project linked to a client profile.'
    if (!amount) nextErrors.amount = 'Enter a positive amount with no more than two decimal places.'
    if (!payment && transactionType === 'Refund' && (!refundOf || amount && amount > refundBalance)) {
      nextErrors.amount = refundOf
        ? `Refund cannot exceed the remaining refundable amount of ${money(refundBalance)}.`
        : 'Select the original receipt to record a refund.'
    }
    if (!parseLocalDate(values.paymentDate)) nextErrors.paymentDate = 'Enter a valid payment date.'
    if (values.scheduleId && transactionType === 'Receipt') {
      if (!allocation) nextErrors.allocatedAmount = 'Enter a positive allocation amount.'
      else if (amount && allocation > amount) nextErrors.allocatedAmount = 'Allocated amount cannot exceed this receipt.'
      else if (allocation > balance) nextErrors.allocatedAmount = 'Allocation cannot exceed the remaining scheduled balance.'
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !amount || (!client && !refundOf) || (!selectedProject && !refundOf)) return
    const allocatedAmount = values.scheduleId && transactionType === 'Receipt' ? allocation : undefined
    const input: PaymentInput = {
      transactionType,
      ...(refundOf ? { refundOfPaymentId: refundOf.id } : {}),
      projectId: selectedProject?.id ?? refundOf?.projectId ?? '',
      clientId: client?.id ?? refundOf?.clientId ?? '',
      amount,
      paymentDate: values.paymentDate,
      method: values.method,
      ...(values.reference.trim() ? { reference: values.reference.trim() } : {}),
      ...(values.notes.trim() ? { notes: values.notes.trim() } : {}),
      recordedBy: values.recordedBy,
      ...(values.scheduleId && allocatedAmount && transactionType === 'Receipt' ? { allocation: { scheduleId: values.scheduleId, amount: allocatedAmount } } : {}),
    }
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(input, payment ? undefined : idempotencyKey)) {
        setSaveError('This receipt could not be saved.')
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const error = (key: string) => errors[key] && <small className="finance-error" role="alert">{errors[key]}</small>

  return (
    <FinanceDialog onCancel={onCancel} subtitle={transactionType === 'Refund' ? 'MANUALLY RECORDED CASH OUTFLOW' : 'MANUALLY RECORDED · NOT PAYMENT PROCESSING'} title={payment ? 'Edit receipt details' : transactionType === 'Refund' ? 'Record a refund' : 'Record a payment'}>
      <form className="finance-form" onSubmit={submit} noValidate>
        {payment && <p className="finance-callout finance-span">Transaction amount, date, and allocation are immutable after recording. Void and record a correction to preserve the audit trail.</p>}
        {refundOf && <p className="finance-callout finance-span">Refund of receipt {refundOf.id}. Refunds reduce recorded cash and any schedule allocation; the amount cannot exceed {money(refundBalance)} remaining on this receipt.</p>}
        {!payment && !refundOf && <label className="finance-field finance-span" htmlFor="payment-project"><span>Project</span><select id="payment-project" onChange={(e) => { setField('projectId', e.target.value); setField('scheduleId', '') }} value={values.projectId}><option value="">Select a project</option>{linkedProjects.map((project) => <option key={project.id} value={project.id}>{project.name} · {project.clientName}</option>)}</select>{error('projectId')}</label>}
        {(payment || refundOf) && <div className="finance-field finance-span"><span>Project / client</span><strong>{projectName(payment?.projectId ?? refundOf?.projectId ?? '', projects)} · {clientName(payment?.clientId ?? refundOf?.clientId ?? '', clients)}</strong></div>}
        {!payment && <>
          <label className="finance-field" htmlFor="payment-amount"><span>{transactionType === 'Refund' ? 'Refund amount' : 'Amount received'}</span><input id="payment-amount" inputMode="decimal" max={transactionType === 'Refund' ? refundBalance : 100000000} onChange={(e) => setField('amount', e.target.value)} step="0.01" type="number" value={values.amount} />{error('amount')}</label>
          <label className="finance-field" htmlFor="payment-date"><span>Payment date</span><input id="payment-date" onChange={(e) => setField('paymentDate', e.target.value)} type="date" value={values.paymentDate} />{error('paymentDate')}</label>
          {!refundOf && transactionType === 'Receipt' && <label className="finance-field" htmlFor="payment-schedule"><span>Allocate to schedule (optional)</span><select id="payment-schedule" onChange={(e) => { setField('scheduleId', e.target.value); setField('allocatedAmount', values.amount) }} value={values.scheduleId}><option value="">Unallocated receipt</option>{availableSchedules.map((schedule) => <option key={schedule.id} value={schedule.id}>{schedule.kind} · due {formatDate(schedule.dueDate)} · remaining {money(availableScheduleBalance(schedule.id, payments, schedules))}</option>)}</select></label>}
          {!refundOf && transactionType === 'Receipt' && values.scheduleId && <label className="finance-field" htmlFor="payment-allocation"><span>Amount allocated</span><input id="payment-allocation" inputMode="decimal" max={balance} onChange={(e) => setField('allocatedAmount', e.target.value)} step="0.01" type="number" value={values.allocatedAmount} />{error('allocatedAmount')}<small>Remaining schedule balance: {money(balance)}</small></label>}
        </>}
        <label className="finance-field" htmlFor="payment-method"><span>Payment method</span><select id="payment-method" onChange={(e) => setField('method', e.target.value)} value={values.method}>{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></label>
        {!payment && <label className="finance-field" htmlFor="payment-recorded-by"><span>Recorded by</span><select id="payment-recorded-by" onChange={(e) => setField('recordedBy', e.target.value)} value={values.recordedBy}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>}
        <label className="finance-field" htmlFor="payment-reference"><span>Payment reference (optional)</span><input id="payment-reference" onChange={(e) => setField('reference', e.target.value)} value={values.reference} /></label>
        <label className="finance-field finance-span" htmlFor="payment-notes"><span>Notes (optional)</span><textarea id="payment-notes" onChange={(e) => setField('notes', e.target.value)} rows={2} value={values.notes} /></label>
        <p className="finance-callout finance-span">{transactionType === 'Refund' ? 'This records a manually entered cash refund; it does not initiate a transfer.' : 'This creates a manual receipt record only. It does not verify that money was received or initiate a payment.'}</p>
        {saveError && <p className="finance-error finance-span" role="alert">{saveError}</p>}
        <footer className="finance-form-actions finance-span"><button className="finance-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="finance-primary-button" disabled={saving} type="submit">{saving ? 'Saving...' : payment ? 'Save details' : transactionType === 'Refund' ? 'Record refund' : 'Record receipt'}</button></footer>
      </form>
    </FinanceDialog>
  )
}

function ScheduleForm({
  projects,
  clients,
  schedules,
  onCancel,
  onSave,
}: {
  projects: Project[]
  clients: Client[]
  schedules: PaymentSchedule[]
  onCancel: () => void
  onSave: (input: PaymentScheduleInput) => Promise<boolean>
}) {
  const [values, setValues] = useState({ projectId: '', kind: 'Advance' as PaymentScheduleKind, expectedAmount: '', dueDate: todayString(), notes: '', recordedBy: 'Jordan Miller' as ProjectPartner })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const selectedProject = projects.find((project) => project.id === values.projectId)
  const linkedClient = selectedProject ? clientForProject(selectedProject.id, clients) : undefined
  const amount = validateAmount(values.expectedAmount)
  const projectScheduled = schedules.filter((schedule) => schedule.projectId === values.projectId && schedule.status !== 'Cancelled').reduce((sum, schedule) => sum + schedule.expectedAmount, 0)
  const remainingContract = Math.max(0, (selectedProject?.budget ?? 0) - projectScheduled)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    if (!selectedProject || !linkedClient) { setError('Select a project linked to a client.'); return }
    if (!amount) { setError('Enter a positive amount with no more than two decimal places.'); return }
    if (amount > remainingContract) { setError(`Amount exceeds the remaining contracted allocation of ${money(remainingContract)}.`); return }
    if (!parseLocalDate(values.dueDate)) { setError('Enter a valid due date.'); return }
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave({ projectId: selectedProject.id, clientId: linkedClient.id, recordedBy: values.recordedBy, kind: values.kind, expectedAmount: amount, dueDate: values.dueDate, ...(values.notes.trim() ? { notes: values.notes.trim() } : {}) })) {
        setError('This schedule could not be saved.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This schedule could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <FinanceDialog onCancel={onCancel} subtitle="PAYMENT SCHEDULE" title="Schedule a project payment">
      <form className="finance-form" onSubmit={submit} noValidate>
        <label className="finance-field finance-span" htmlFor="schedule-project"><span>Project</span><select id="schedule-project" onChange={(e) => { setValues((current) => ({ ...current, projectId: e.target.value })); setError('') }} value={values.projectId}><option value="">Select a project</option>{projects.filter((project) => clients.some((client) => client.linkedProjectIds.includes(project.id))).map((project) => <option key={project.id} value={project.id}>{project.name} · {money(project.budget)} contracted</option>)}</select></label>
        <label className="finance-field" htmlFor="schedule-kind"><span>Payment type</span><select id="schedule-kind" onChange={(e) => setValues((current) => ({ ...current, kind: e.target.value as PaymentScheduleKind }))} value={values.kind}>{paymentScheduleKinds.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
        <label className="finance-field" htmlFor="schedule-amount"><span>Expected amount</span><input id="schedule-amount" max={remainingContract} onChange={(e) => { setValues((current) => ({ ...current, expectedAmount: e.target.value })); setError('') }} step="0.01" type="number" value={values.expectedAmount} /><small>Unallocated contract amount: {money(remainingContract)}</small></label>
        <label className="finance-field" htmlFor="schedule-date"><span>Due date</span><input id="schedule-date" onChange={(e) => setValues((current) => ({ ...current, dueDate: e.target.value }))} type="date" value={values.dueDate} /></label>
        <label className="finance-field" htmlFor="schedule-recorded-by"><span>Recorded by</span><select id="schedule-recorded-by" onChange={(e) => setValues((current) => ({ ...current, recordedBy: e.target.value as ProjectPartner }))} value={values.recordedBy}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
        <label className="finance-field finance-span" htmlFor="schedule-notes"><span>Notes (optional)</span><textarea id="schedule-notes" onChange={(e) => setValues((current) => ({ ...current, notes: e.target.value }))} rows={2} value={values.notes} /></label>
        {error && <p className="finance-error finance-span" role="alert">{error}</p>}
        <footer className="finance-form-actions finance-span"><button className="finance-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="finance-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : 'Create schedule'}</button></footer>
      </form>
    </FinanceDialog>
  )
}

function ExpenseForm({
  expense,
  projects,
  onCancel,
  onSave,
}: {
  expense?: BusinessExpense
  projects: Project[]
  onCancel: () => void
  onSave: (input: BusinessExpenseInput) => Promise<boolean>
}) {
  const [values, setValues] = useState<ExpenseFormValues>(() => expense ? {
    title: expense.title,
    description: expense.description,
    category: expense.category,
    amount: String(expense.amount),
    expenseDate: expense.expenseDate,
    method: expense.method,
    vendor: expense.vendor ?? '',
    receiptReference: expense.receiptReference ?? '',
    projectId: expense.projectId ?? '',
    recordedBy: expense.recordedBy,
    notes: expense.notes ?? '',
  } : {
    title: '',
    description: '',
    category: 'Other',
    amount: '',
    expenseDate: todayString(),
    method: 'Bank Transfer',
    vendor: '',
    receiptReference: '',
    projectId: '',
    recordedBy: 'Jordan Miller',
    notes: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const amount = validateAmount(values.amount)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingRef.current) return
    if (!values.title.trim()) { setError('Enter an expense title.'); return }
    if (!amount) { setError('Enter a positive amount with no more than two decimal places.'); return }
    if (!parseLocalDate(values.expenseDate)) { setError('Enter a valid expense date.'); return }
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave({
        title: values.title.trim(),
        description: values.description.trim(),
        category: values.category,
        amount,
        expenseDate: values.expenseDate,
        method: values.method,
        ...(values.vendor.trim() ? { vendor: values.vendor.trim() } : {}),
        ...(values.receiptReference.trim() ? { receiptReference: values.receiptReference.trim() } : {}),
        ...(values.projectId ? { projectId: values.projectId } : {}),
        recordedBy: values.recordedBy,
        ...(values.notes.trim() ? { notes: values.notes.trim() } : {}),
      })) setError('This expense could not be saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This expense could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <FinanceDialog onCancel={onCancel} subtitle="BUSINESS EXPENSE" title={expense ? 'Edit expense' : 'Record an expense'}>
      <form className="finance-form" onSubmit={submit} noValidate>
        <label className="finance-field" htmlFor="expense-title"><span>Title</span><input autoFocus id="expense-title" maxLength={120} onChange={(e) => setValues((current) => ({ ...current, title: e.target.value }))} value={values.title} /></label>
        <label className="finance-field" htmlFor="expense-category"><span>Category</span><select id="expense-category" onChange={(e) => setValues((current) => ({ ...current, category: e.target.value as ExpenseCategory }))} value={values.category}>{expenseCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="finance-field" htmlFor="expense-amount"><span>Amount</span><input id="expense-amount" step="0.01" type="number" min="0.01" max="100000000" onChange={(e) => setValues((current) => ({ ...current, amount: e.target.value }))} value={values.amount} /></label>
        <label className="finance-field" htmlFor="expense-date"><span>Expense date</span><input id="expense-date" onChange={(e) => setValues((current) => ({ ...current, expenseDate: e.target.value }))} type="date" value={values.expenseDate} /></label>
        <label className="finance-field" htmlFor="expense-method"><span>Payment method</span><select id="expense-method" onChange={(e) => setValues((current) => ({ ...current, method: e.target.value as PaymentMethod }))} value={values.method}>{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></label>
        <label className="finance-field" htmlFor="expense-vendor"><span>Vendor / payee (optional)</span><input id="expense-vendor" onChange={(e) => setValues((current) => ({ ...current, vendor: e.target.value }))} value={values.vendor} /></label>
        <label className="finance-field" htmlFor="expense-project"><span>Project (optional)</span><select id="expense-project" onChange={(e) => setValues((current) => ({ ...current, projectId: e.target.value }))} value={values.projectId}><option value="">Business-wide expense</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label className="finance-field" htmlFor="expense-partner"><span>Recorded by</span><select id="expense-partner" onChange={(e) => setValues((current) => ({ ...current, recordedBy: e.target.value as ProjectPartner }))} value={values.recordedBy}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
        <label className="finance-field finance-span" htmlFor="expense-description"><span>Description (optional)</span><textarea id="expense-description" onChange={(e) => setValues((current) => ({ ...current, description: e.target.value }))} rows={2} value={values.description} /></label>
        <label className="finance-field finance-span" htmlFor="expense-receipt"><span>Receipt attachment reference (optional)</span><input id="expense-receipt" onChange={(e) => setValues((current) => ({ ...current, receiptReference: e.target.value }))} placeholder="Reference only; file upload is not configured" value={values.receiptReference} /><small>No receipt files are uploaded or stored by this demo.</small></label>
        <label className="finance-field finance-span" htmlFor="expense-notes"><span>Notes (optional)</span><textarea id="expense-notes" onChange={(e) => setValues((current) => ({ ...current, notes: e.target.value }))} rows={2} value={values.notes} /></label>
        {error && <p className="finance-error finance-span" role="alert">{error}</p>}
        <footer className="finance-form-actions finance-span"><button className="finance-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="finance-primary-button" disabled={saving} type="submit">{saving ? 'Saving…' : expense ? 'Save changes' : 'Record expense'}</button></footer>
      </form>
    </FinanceDialog>
  )
}

function SummaryCard({ label, value, note, tone, currency = 'INR' }: { label: string; value: number; note: string; tone?: string; currency?: 'INR' | 'USD' }) {
  return <article className={`finance-summary-card${tone ? ` ${tone}` : ''}`}><span>{label}</span><strong>{money(value, currency)}</strong><small>{note}</small></article>
}

function financeAudit(action: string, details: string, recordedBy: ProjectPartner): FinanceAuditEntry {
  return { id: `audit-${crypto.randomUUID()}`, action, details, createdAt: new Date().toISOString(), recordedBy }
}

export default function FinancePage({ onOpenInvoice }: { onOpenInvoice?: (invoiceId: string) => void }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [schedules, setSchedules] = useState<PaymentSchedule[]>([])
  const [expenses, setExpenses] = useState<BusinessExpense[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<FinanceTab>('Overview')
  const [projectFilter, setProjectFilter] = useState('All projects')
  const [period, setPeriod] = useState('month')
  const [search, setSearch] = useState('')
  const [methodFilter, setMethodFilter] = useState('All methods')
  const [clientFilter, setClientFilter] = useState('All clients')
  const [categoryFilter, setCategoryFilter] = useState('All categories')
  const [expenseSort, setExpenseSort] = useState<'newest' | 'oldest' | 'amount-high' | 'title'>('newest')
  const [showArchivedExpenses, setShowArchivedExpenses] = useState(false)
  const [modal, setModal] = useState<ModalState>(null)
  const [notice, setNotice] = useState('')
  const [voidReason, setVoidReason] = useState('')
  const [startDate, setStartDate] = useState(() => {
    const date = new Date()
    return localDateString(new Date(date.getFullYear(), date.getMonth(), 1, 12))
  })
  const [endDate, setEndDate] = useState(todayString())
  const [paymentDateFrom, setPaymentDateFrom] = useState('')
  const [paymentDateTo, setPaymentDateTo] = useState('')
  const [expenseDateFrom, setExpenseDateFrom] = useState('')
  const [expenseDateTo, setExpenseDateTo] = useState('')
  const invalidReportingRange = startDate > endDate
  const refresh = useCallback(async () => {
    try {
      const [loadedProjects, loadedClients, loadedPayments, loadedInvoices, loadedSchedules, loadedExpenses] = await Promise.all([
        listRecords<Project>('projects'),
        listRecords<Client>('clients'),
        listRecords<ClientPayment>('payments'),
        listRecords<Invoice>('invoices'),
        listRecords<PaymentSchedule>('payment-schedules'),
        listRecords<BusinessExpense>('expenses'),
      ])
      setProjects(loadedProjects)
      setClients(loadedClients)
      setPayments(loadedPayments)
      setInvoices(loadedInvoices)
      setSchedules(loadedSchedules)
      setExpenses(loadedExpenses)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not load finance records.')
    } finally {
      setLoading(false)
    }
  }, [])
  useWorkspaceDataRefresh(refresh, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh finance records.'))
  useEffect(() => { void refresh() }, [refresh])
  const valid = useMemo(() => validPayments(payments), [payments])
  const activeExpenses = expenses.filter((expense) => !expense.archivedAt)
  const rangedPayments = valid.filter((payment) => (
    payment.paymentDate >= startDate
    && payment.paymentDate <= endDate
    && (projectFilter === 'All projects' || payment.projectId === projectFilter)
  ))
  const rangedExpenses = activeExpenses.filter((expense) => (
    expense.expenseDate >= startDate
    && expense.expenseDate <= endDate
    && (projectFilter === 'All projects' || expense.projectId === projectFilter)
  ))
  const summaries = projectFinanceSummaries(projects, payments, expenses, invoices, todayString())
  const projectSummaries = summaries.filter((summary) => projectFilter === 'All projects' || summary.projectId === projectFilter)
  const totalContracted = totalContractedValue(projectFilter === 'All projects' ? projects : projects.filter((project) => project.id === projectFilter))
  const legacyUsdContracted = totalContractedValue(projectFilter === 'All projects' ? projects : projects.filter((project) => project.id === projectFilter), 'USD')
  const totalReceived = cashReceived(payments.filter((payment) => projectFilter === 'All projects' || payment.projectId === projectFilter))
  const legacyUsdReceived = cashReceived(payments.filter((payment) => projectFilter === 'All projects' || payment.projectId === projectFilter), undefined, 'USD')
  const projectScope = projectFilter === 'All projects' ? undefined : projectFilter
  const legacyUsdInvoiced = totalInvoicedAmount(invoices, projectScope, 'USD')
  const legacyUsdReceivable = outstandingInvoiceReceivables(invoices, payments, todayString(), projectScope, 'USD')
  const periodIncome = cashReceived(rangedPayments)
  const periodExpenses = recordedExpenses(rangedExpenses, { startDate, endDate })
  const periodNet = netCashFlow(rangedPayments, rangedExpenses, { startDate, endDate })
  const expensesTotal = recordedExpenses(activeExpenses, undefined, projectFilter === 'All projects' ? undefined : projectFilter)
  const legacyUsdExpenses = recordedExpenses(activeExpenses, undefined, projectFilter === 'All projects' ? undefined : projectFilter, 'USD')
  const schedulesWithStatus = schedules.map((schedule) => ({ ...schedule, currentStatus: scheduleStatus(schedule, payments, todayString()), remaining: scheduleBalance(schedule, payments) }))
  const upcoming = schedulesWithStatus.filter((schedule) => schedule.currentStatus === 'Scheduled' || schedule.currentStatus === 'Partially Paid')
    .filter((schedule) => schedule.dueDate >= todayString() && (projectFilter === 'All projects' || schedule.projectId === projectFilter))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const overdue = schedulesWithStatus.filter((schedule) => schedule.currentStatus === 'Overdue' || schedule.currentStatus === 'Partially Paid' && schedule.dueDate < todayString())
    .filter((schedule) => projectFilter === 'All projects' || schedule.projectId === projectFilter)
  const legacyUsdOverdueSchedules = overdue.filter((schedule) => schedule.currency === 'USD').reduce((sum, schedule) => sum + schedule.remaining, 0)
  const invoiceDue = invoices
    .map((invoice) => withInvoicePaymentState(invoice, payments, todayString()))
    .filter((invoice) => (invoice.status === 'Issued' || invoice.status === 'Partially Paid') && invoice.balanceMinor > 0)
    .filter((invoice) => invoice.projectId ? projectFilter === 'All projects' || invoice.projectId === projectFilter : projectFilter === 'All projects')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const overdueInvoiceBalance = invoices
    .map((invoice) => withInvoicePaymentState(invoice, payments, todayString()))
    .filter((invoice) => invoice.status === 'Overdue' && invoice.currency === 'INR')
    .filter((invoice) => invoice.projectId ? projectFilter === 'All projects' || invoice.projectId === projectFilter : projectFilter === 'All projects')
    .reduce((sum, invoice) => sum + invoice.balanceMinor / 100, 0)
  const legacyUsdOverdueInvoiceBalance = invoices
    .map((invoice) => withInvoicePaymentState(invoice, payments, todayString()))
    .filter((invoice) => invoice.status === 'Overdue' && invoice.currency === 'USD')
    .filter((invoice) => invoice.projectId ? projectFilter === 'All projects' || invoice.projectId === projectFilter : projectFilter === 'All projects')
    .reduce((sum, invoice) => sum + invoice.balanceMinor / 100, 0)
  const months = monthlyTotals(payments.filter((payment) => projectFilter === 'All projects' || payment.projectId === projectFilter), activeExpenses.filter((expense) => projectFilter === 'All projects' || expense.projectId === projectFilter), 6)
  const maxChartValue = Math.max(1, ...months.flatMap((month) => [month.income, month.expenses]))
  const normalizedSearch = search.trim().toLocaleLowerCase()

  const setPresetPeriod = (preset: string) => {
    const now = new Date()
    if (preset === 'month') {
      setStartDate(localDateString(new Date(now.getFullYear(), now.getMonth(), 1, 12)))
      setEndDate(todayString())
    } else if (preset === 'quarter') {
      const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3
      setStartDate(localDateString(new Date(now.getFullYear(), quarterStartMonth, 1, 12)))
      setEndDate(todayString())
    } else {
      setStartDate(`${now.getFullYear()}-01-01`)
      setEndDate(todayString())
    }
    setPeriod(preset)
  }
  const savePayment = async (input: PaymentInput, idempotencyKey?: string): Promise<boolean> => {
    try {
      if (modal?.kind === 'payment' && modal.payment) {
        const updated = await updateRecord<ClientPayment>('payments', modal.payment.id, {
          ...modal.payment,
          method: input.method,
          reference: input.reference,
          notes: input.notes,
          updatedAt: new Date().toISOString(),
          auditHistory: [financeAudit('Metadata updated', 'Updated method, reference, or notes.', modal.payment.recordedBy), ...modal.payment.auditHistory],
        })
        setPayments((current) => current.map((payment) => payment.id === updated.id ? updated : payment))
        setModal(null)
        setNotice('Payment metadata updated; the change was added to its audit history.')
        return true
      }
      const timestamp = new Date().toISOString()
      const currency = input.currency
        ?? (modal?.kind === 'payment' ? modal.refundOf?.currency : undefined)
        ?? (input.projectId ? projects.find((project) => project.id === input.projectId)?.currency : undefined)
        ?? 'INR'
      const created = await createRecord<ClientPayment>('payments', {
        ...input,
        currency,
        status: 'Recorded',
        createdAt: timestamp,
        updatedAt: timestamp,
        auditHistory: [financeAudit(input.transactionType === 'Refund' ? 'Refund recorded' : 'Receipt recorded', `Manually recorded ${input.transactionType.toLowerCase()} of ${input.amount.toFixed(2)}.`, input.recordedBy)],
      }, { idempotencyKey })
      setPayments((current) => [created, ...current])
      setModal(null)
      setNotice(input.transactionType === 'Refund'
        ? 'Manual refund recorded; the amount is deducted from cash totals and schedule allocations.'
        : 'Manual payment receipt recorded in the workspace transaction ledger.')
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this transaction.')
      return false
    }
  }
  const confirmVoidPayment = async () => {
    if (modal?.kind !== 'void-payment') return
    if (!voidReason.trim()) {
      setNotice('Enter a reason before voiding this receipt.')
      return
    }
    try {
      const updated = await updateRecord<ClientPayment>('payments', modal.payment.id, {
        ...modal.payment,
        status: 'Voided',
        voidReason: voidReason.trim(),
        updatedAt: new Date().toISOString(),
        auditHistory: [financeAudit('Voided', voidReason.trim(), modal.payment.recordedBy), ...modal.payment.auditHistory],
      })
      setPayments((current) => current.map((payment) => payment.id === updated.id ? updated : payment))
      setModal(null)
      setVoidReason('')
      setNotice('Financial transaction voided. It is excluded from relevant totals and remains in the audit history.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Payment receipt could not be voided.')
    }
  }
  const saveSchedule = async (input: PaymentScheduleInput): Promise<boolean> => {
    try {
      const timestamp = new Date().toISOString()
      const currency = projects.find((project) => project.id === input.projectId)?.currency ?? 'INR'
      const created = await createRecord<PaymentSchedule>('payment-schedules', {
        ...input,
        currency,
        status: 'Scheduled',
        createdAt: timestamp,
        updatedAt: timestamp,
        auditHistory: [financeAudit('Scheduled', `Expected amount ${input.expectedAmount.toFixed(2)} due ${input.dueDate}.`, input.recordedBy)],
      })
      setSchedules((current) => [created, ...current])
      setModal(null)
      setNotice('Payment schedule added.')
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not create this schedule.')
      return false
    }
  }
  const cancelSchedule = async () => {
    if (modal?.kind !== 'cancel-schedule') return
    try {
      const updated = await updateRecord<PaymentSchedule>('payment-schedules', modal.schedule.id, {
        ...modal.schedule,
        status: 'Cancelled',
        updatedAt: new Date().toISOString(),
        auditHistory: [financeAudit('Cancelled', 'Schedule cancelled by a workspace partner.', modal.schedule.recordedBy), ...modal.schedule.auditHistory],
      })
      setSchedules((current) => current.map((schedule) => schedule.id === updated.id ? updated : schedule))
      setNotice('Payment schedule cancelled and retained in history.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'This schedule could not be cancelled.')
    }
    setModal(null)
  }
  const saveExpense = async (input: BusinessExpenseInput): Promise<boolean> => {
    try {
      const timestamp = new Date().toISOString()
      if (modal?.kind === 'expense' && modal.expense) {
        const previous = `${modal.expense.amount.toFixed(2)} on ${modal.expense.expenseDate}`
        const updated = await updateRecord<BusinessExpense>('expenses', modal.expense.id, {
          ...modal.expense,
          ...input,
          updatedAt: timestamp,
          auditHistory: [financeAudit('Updated', `Changed from ${previous} to ${input.amount.toFixed(2)} on ${input.expenseDate}.`, input.recordedBy), ...modal.expense.auditHistory],
        })
        setExpenses((current) => current.map((expense) => expense.id === updated.id ? updated : expense))
        setNotice('Expense updated and audit history recorded.')
      } else {
        const created = await createRecord<BusinessExpense>('expenses', {
          ...input,
          currency: 'INR',
          archivedAt: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          auditHistory: [financeAudit('Recorded', `Expense recorded for ${input.amount.toFixed(2)}.`, input.recordedBy)],
        })
        setExpenses((current) => [created, ...current])
        setNotice('Expense recorded.')
      }
      setModal(null)
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this expense.')
      return false
    }
  }
  const confirmArchiveExpense = async () => {
    if (modal?.kind !== 'archive-expense') return
    try {
      const timestamp = new Date().toISOString()
      const updated = await updateRecord<BusinessExpense>('expenses', modal.expense.id, {
        ...modal.expense,
        archivedAt: timestamp,
        updatedAt: timestamp,
        auditHistory: [financeAudit('Archived', 'Expense archived; it is excluded from active totals.', modal.expense.recordedBy), ...modal.expense.auditHistory],
      })
      setExpenses((current) => current.map((expense) => expense.id === updated.id ? updated : expense))
      setNotice('Expense archived and excluded from active totals.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'This expense could not be archived.')
    }
    setModal(null)
  }

  const paymentRows = payments.filter((payment) => {
    const searchText = `${payment.transactionType} ${clientName(payment.clientId, clients)} ${projectName(payment.projectId, projects)} ${payment.reference ?? ''} ${payment.notes ?? ''}`.toLocaleLowerCase()
    if (normalizedSearch && !searchText.includes(normalizedSearch)) return false
    if (methodFilter !== 'All methods' && payment.method !== methodFilter) return false
    if (clientFilter !== 'All clients' && payment.clientId !== clientFilter) return false
    if (projectFilter !== 'All projects' && payment.projectId !== projectFilter) return false
    if (paymentDateFrom && payment.paymentDate < paymentDateFrom) return false
    if (paymentDateTo && payment.paymentDate > paymentDateTo) return false
    return true
  }).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
  const expenseRows = expenses.filter((expense) => {
    if (Boolean(expense.archivedAt) !== showArchivedExpenses) return false
    const searchText = `${expense.title} ${expense.description} ${expense.vendor ?? ''} ${projectName(expense.projectId ?? '', projects)}`.toLocaleLowerCase()
    if (normalizedSearch && !searchText.includes(normalizedSearch)) return false
    if (categoryFilter !== 'All categories' && expense.category !== categoryFilter) return false
    if (projectFilter !== 'All projects' && expense.projectId !== projectFilter) return false
    if (expenseDateFrom && expense.expenseDate < expenseDateFrom) return false
    if (expenseDateTo && expense.expenseDate > expenseDateTo) return false
    return true
  }).sort((a, b) => {
    if (expenseSort === 'oldest') return a.expenseDate.localeCompare(b.expenseDate)
    if (expenseSort === 'amount-high') return b.amount - a.amount
    if (expenseSort === 'title') return a.title.localeCompare(b.title)
    return b.expenseDate.localeCompare(a.expenseDate)
  })

  return (
    <div className="page-content finance-page">
      <div className="finance-demo-note"><span className="demo-indicator" /> Finance records are stored in the workspace database. Receipts are manually entered and are not payment-verified.</div>
      {notice && <div className="finance-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
      {loading && <p role="status">Loading finance records…</p>}
      <header className="finance-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Finance</h1><p className="finance-subtitle">Track recorded cash, contract balances, and business costs.</p></div>
        <button className="finance-primary-button" onClick={() => { setTab('Payments'); setModal({ kind: 'payment' }) }}>＋ Record payment</button>
      </header>
      <nav aria-label="Finance sections" className="finance-tabs">
        {(['Overview', 'Payments', 'Schedules', 'Expenses'] as const).map((item) => <button aria-current={tab === item ? 'page' : undefined} className={tab === item ? 'active' : ''} key={item} onClick={() => { setTab(item); setSearch('') }}>{item}</button>)}
      </nav>

      {tab === 'Overview' && <>
        <div className="finance-period-controls">
          <div className="finance-presets" aria-label="Reporting period">
            {[['month', 'This month'], ['quarter', 'This quarter'], ['year', 'This year']].map(([value, label]) => <button className={period === value ? 'active' : ''} key={value} onClick={() => setPresetPeriod(value)}>{label}</button>)}
          </div>
          <label htmlFor="finance-start-date"><span>From</span><input id="finance-start-date" onChange={(e) => { setStartDate(e.target.value); setPeriod('custom') }} type="date" value={startDate} /></label>
          <label htmlFor="finance-end-date"><span>To</span><input id="finance-end-date" onChange={(e) => { setEndDate(e.target.value); setPeriod('custom') }} type="date" value={endDate} /></label>
          <label htmlFor="finance-project-filter"><span>Project</span><select id="finance-project-filter" onChange={(e) => setProjectFilter(e.target.value)} value={projectFilter}><option>All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          {invalidReportingRange && <p className="finance-error finance-span" role="alert">The reporting start date must be on or before the end date.</p>}
        </div>
        <section aria-label="Financial summary" className="finance-summary-grid">
          <SummaryCard label="Contracted project value" value={totalContracted} note={`INR project budgets${legacyUsdContracted ? ` · Legacy USD: ${money(legacyUsdContracted, 'USD')}` : ''}`} />
          <SummaryCard label="Invoiced amount" value={totalInvoicedAmount(invoices, projectScope)} note={`Issued INR invoices${legacyUsdInvoiced ? ` · Legacy USD: ${money(legacyUsdInvoiced, 'USD')}` : ''}`} />
          <SummaryCard label="Net payments received" value={totalReceived} note={`INR receipts less valid refunds${legacyUsdReceived ? ` · Legacy USD: ${money(legacyUsdReceived, 'USD')}` : ''}`} />
          <SummaryCard label="Outstanding receivables" value={outstandingInvoiceReceivables(invoices, payments, todayString(), projectScope)} note={`Unpaid INR invoices${legacyUsdReceivable ? ` · Legacy USD: ${money(legacyUsdReceivable, 'USD')}` : ''}`} tone="warning" />
          <SummaryCard label="Recorded expenses" value={expensesTotal} note={`Active INR expense records${legacyUsdExpenses ? ` · Legacy USD: ${money(legacyUsdExpenses, 'USD')}` : ''}`} />
          <SummaryCard label="Net cash position" value={roundMoney(totalReceived - expensesTotal)} note="All-time recorded receipts less expenses" tone="positive" />
          <SummaryCard label="Period net cash flow" value={periodNet} note={`${money(periodIncome)} receipts − ${money(periodExpenses)} expenses for selected period`} tone={periodNet < 0 ? 'warning' : 'positive'} />
        </section>
        <section className="finance-overview-grid">
          <article className="panel finance-chart-panel">
            <div className="finance-section-heading"><div><h2>Monthly cash flow</h2><p>Net recorded receipts (after refunds) and expenses · last six months</p></div><div className="finance-chart-legend"><span><i className="income-key" />Net receipts</span><span><i className="expense-key" />Expenses</span></div></div>
            {months.some((month) => month.income || month.expenses) ? <div aria-label="Monthly recorded receipts and expenses" className="finance-chart">{months.map((month) => <div className="finance-chart-month" key={`${month.month}-${month.income}-${month.expenses}`}><div className="finance-chart-bars"><i aria-label={`Receipts ${money(month.income)}`} className={`income-bar${month.income ? '' : ' is-zero'}`} style={{ height: `${month.income ? Math.max(3, month.income / maxChartValue * 100) : 0}%` }} /><i aria-label={`Expenses ${money(month.expenses)}`} className={`expense-bar${month.expenses ? '' : ' is-zero'}`} style={{ height: `${month.expenses ? Math.max(3, month.expenses / maxChartValue * 100) : 0}%` }} /></div><small>{month.month}</small></div>)}</div> : <div className="finance-chart-empty"><strong>No recorded cash activity yet</strong><span>Record a client payment or expense to populate this chart.</span></div>}
          </article>
          <article className="panel finance-upcoming-panel">
            <div className="finance-section-heading"><div><h2>Upcoming payment due dates</h2><p>Open invoices and payment schedules</p></div><button className="finance-text-link" onClick={() => setTab('Schedules')}>Schedules →</button></div>
            {upcoming.length || invoiceDue.length ? <ul className="finance-compact-list">
              {invoiceDue.slice(0, 5).map((invoice) => <li key={invoice.id}><span className="finance-date-mark">{formatDate(invoice.dueDate).split(' ')[1]?.replace(',', '')}</span><div><strong>Invoice {invoice.invoiceNumber}</strong><small>{clientName(invoice.clientId, clients)} · Due {formatDate(invoice.dueDate)} · {invoice.status}</small></div><button className="finance-row-link" onClick={() => onOpenInvoice?.(invoice.id)}>{money(invoice.balanceMinor / 100, invoice.currency)}</button></li>)}
              {upcoming.slice(0, 5).map((schedule) => <li key={schedule.id}><span className="finance-date-mark">{formatDate(schedule.dueDate).split(' ')[1]?.replace(',', '')}</span><div><strong>{projectName(schedule.projectId, projects)} · {schedule.kind}</strong><small>{clientName(schedule.clientId, clients)} · Due {formatDate(schedule.dueDate)}</small></div><b>{money(schedule.remaining, schedule.currency ?? 'USD')}</b></li>)}
            </ul> : <p className="finance-empty-small">No upcoming due dates. Issue an invoice or create a payment schedule to track expected installments.</p>}
            <div className="finance-overdue-box"><div><strong>Overdue INR invoices</strong><span>Issued invoice balances past due{legacyUsdOverdueInvoiceBalance ? ` · Legacy USD: ${money(legacyUsdOverdueInvoiceBalance, 'USD')}` : ''}</span></div><b>{money(overdueInvoiceBalance)}</b></div>
            <div className="finance-overdue-box"><div><strong>Overdue INR scheduled amounts</strong><span>Unpaid schedule amounts past due{legacyUsdOverdueSchedules ? ` · Legacy USD: ${money(legacyUsdOverdueSchedules, 'USD')}` : ''}</span></div><b>{money(overdue.filter((schedule) => schedule.currency === 'INR').reduce((sum, schedule) => sum + schedule.remaining, 0))}</b></div>
          </article>
        </section>
        <section className="panel finance-project-panel">
          <div className="finance-section-heading"><div><h2>Project financial summary</h2><p>Budgets come from project records; receipts and expenses from finance records.</p></div></div>
          {projectSummaries.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Project</th><th>Contracted</th><th>Invoiced</th><th>Received</th><th>Invoice balance</th><th>Contract balance*</th><th>Expenses</th><th>Net cash</th></tr></thead><tbody>{projectSummaries.map((summary) => <tr key={summary.projectId}><td>{projectName(summary.projectId, projects)}</td><td>{money(summary.contractedValue, summary.currency)}</td><td>{money(summary.invoicedAmount, summary.currency)}</td><td>{money(summary.cashReceived, summary.currency)}</td><td>{money(summary.outstandingReceivable, summary.currency)}</td><td>{money(summary.unreceivedContractBalance, summary.currency)}</td><td>{money(summary.expenses, summary.currency)}</td><td>{money(summary.netCashContribution, summary.currency)}</td></tr>)}</tbody></table><p className="finance-table-footnote">* Contract balance is contracted value less manually recorded receipts; it is not an invoice receivable. It may include work not yet invoiced.</p></div> : <p className="finance-empty-small">No projects match this filter.</p>}
        </section>
        <section className="panel finance-recent-panel">
          <div className="finance-section-heading"><div><h2>Recent transactions</h2><p>Latest active receipts and expenses</p></div></div>
          {[...valid.slice(0, 4).map((payment) => ({ id: payment.id, title: `${clientName(payment.clientId, clients)} · ${payment.transactionType}`, date: payment.paymentDate, amount: payment.transactionType === 'Refund' ? -payment.amount : payment.amount, type: payment.transactionType })), ...activeExpenses.slice(0, 4).map((expense) => ({ id: expense.id, title: expense.title, date: expense.expenseDate, amount: -expense.amount, type: 'Expense' }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).length ? <ul className="finance-compact-list">{[...valid.slice(0, 4).map((payment) => ({ id: payment.id, title: `${clientName(payment.clientId, clients)} · ${payment.transactionType}`, date: payment.paymentDate, amount: payment.transactionType === 'Refund' ? -payment.amount : payment.amount, type: payment.transactionType })), ...activeExpenses.slice(0, 4).map((expense) => ({ id: expense.id, title: expense.title, date: expense.expenseDate, amount: -expense.amount, type: 'Expense' }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((transaction) => <li key={`${transaction.type}:${transaction.id}`}><span className={`finance-transaction-mark ${transaction.type.toLowerCase()}`}>{transaction.amount < 0 ? '−' : '＋'}</span><div><strong>{transaction.title}</strong><small>{transaction.type} · {formatDate(transaction.date)}</small></div><b className={transaction.amount < 0 ? 'expense-value' : 'income-value'}>{money(transaction.amount)}</b></li>)}</ul> : <p className="finance-empty-small">No payment or expense transactions have been recorded.</p>}
        </section>
      </>}

      {tab === 'Payments' && <section className="panel finance-record-panel">
        <div className="finance-section-heading"><div><h2>Payment records</h2><p>Manual receipt ledger · voided receipts remain visible and auditable</p></div><button className="finance-primary-button" onClick={() => setModal({ kind: 'payment' })}>＋ Record payment</button></div>
        <div className="finance-record-filters"><label className="finance-record-search"><span className="visually-hidden">Search payments</span><input onChange={(e) => setSearch(e.target.value)} placeholder="Search client, project, reference..." value={search} /></label><label htmlFor="payment-filter-client"><span className="visually-hidden">Filter payments by client</span><select id="payment-filter-client" onChange={(e) => setClientFilter(e.target.value)} value={clientFilter}><option>All clients</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.contactName}</option>)}</select></label><label htmlFor="payment-filter-project"><span className="visually-hidden">Filter payments by project</span><select id="payment-filter-project" onChange={(e) => setProjectFilter(e.target.value)} value={projectFilter}><option>All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label htmlFor="payment-filter-method"><span className="visually-hidden">Filter by payment method</span><select id="payment-filter-method" onChange={(e) => setMethodFilter(e.target.value)} value={methodFilter}><option>All methods</option>{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></label><label htmlFor="payment-date-from"><span className="visually-hidden">Payments from date</span><input id="payment-date-from" onChange={(e) => setPaymentDateFrom(e.target.value)} type="date" value={paymentDateFrom} /></label><label htmlFor="payment-date-to"><span className="visually-hidden">Payments through date</span><input id="payment-date-to" onChange={(e) => setPaymentDateTo(e.target.value)} type="date" value={paymentDateTo} /></label></div>
        {paymentRows.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Transaction</th><th>Type</th><th>Client / project</th><th>Date</th><th>Method</th><th>Allocation</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>{paymentRows.map((payment) => <tr key={payment.id}><td><button className="finance-row-link" onClick={() => setModal({ kind: 'payment-details', payment })}>{payment.id.slice(-8)}</button></td><td>{payment.transactionType}</td><td>{clientName(payment.clientId, clients)}<small>{projectName(payment.projectId, projects)}</small></td><td>{formatDate(payment.paymentDate)}</td><td>{payment.method}</td><td>{payment.allocation ? money(payment.allocation.amount, payment.currency ?? 'USD') : 'Unallocated'}</td><td className={payment.transactionType === 'Refund' ? 'expense-value' : 'income-value'}>{payment.transactionType === 'Refund' ? '−' : ''}{money(payment.amount, payment.currency ?? 'USD')}</td><td><span className={`finance-record-status ${payment.status.toLowerCase()}`}>{payment.status}</span></td><td><button className="finance-row-link" onClick={() => setModal({ kind: 'payment-details', payment })}>Details</button></td></tr>)}</tbody></table></div> : <div className="finance-empty-state"><h3>{payments.length ? 'No payment records match these filters' : 'No payment records yet'}</h3><p>Record a received payment manually. No payment gateway or provider verification is connected.</p>{!payments.length && <button className="finance-primary-button" onClick={() => setModal({ kind: 'payment' })}>＋ Record first payment</button>}</div>}
      </section>}

      {tab === 'Schedules' && <section className="panel finance-record-panel">
        <div className="finance-section-heading"><div><h2>Payment schedules</h2><p>Advances, milestones, installments, and final payments</p></div><button className="finance-primary-button" onClick={() => setModal({ kind: 'schedule' })}>＋ Schedule payment</button></div>
        {schedulesWithStatus.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Project / client</th><th>Type</th><th>Due date</th><th>Expected</th><th>Paid</th><th>Remaining</th><th>Status</th><th>Action</th></tr></thead><tbody>{schedulesWithStatus.map((schedule) => <tr key={schedule.id}><td>{projectName(schedule.projectId, projects)}<small>{clientName(schedule.clientId, clients)}</small></td><td>{schedule.kind}</td><td>{formatDate(schedule.dueDate)}</td><td>{money(schedule.expectedAmount, schedule.currency ?? 'USD')}</td><td>{money(roundMoney(schedule.expectedAmount - schedule.remaining), schedule.currency ?? 'USD')}</td><td>{money(schedule.remaining, schedule.currency ?? 'USD')}</td><td><span className={`finance-record-status ${schedule.currentStatus.toLowerCase().replace(/\s+/g, '-')}`}>{schedule.currentStatus}</span></td><td>{schedule.currentStatus !== 'Paid' && schedule.currentStatus !== 'Cancelled' && <><button className="finance-row-link" onClick={() => setModal({ kind: 'payment', schedule })}>Record payment</button><button className="finance-row-link destructive" onClick={() => setModal({ kind: 'cancel-schedule', schedule })}>Cancel</button></>}</td></tr>)}</tbody></table></div> : <div className="finance-empty-state"><h3>No payment schedules yet</h3><p>Plan a project advance, milestone, installment, or final payment against its contracted budget.</p><button className="finance-primary-button" onClick={() => setModal({ kind: 'schedule' })}>＋ Create schedule</button></div>}
      </section>}

      {tab === 'Expenses' && <section className="panel finance-record-panel">
        <div className="finance-section-heading"><div><h2>Business expenses</h2><p>{showArchivedExpenses ? 'Archived records' : 'Active recorded expenses'} · audit history retained for updates</p></div><div className="finance-heading-actions"><button className="finance-secondary-button" onClick={() => setShowArchivedExpenses(!showArchivedExpenses)}>{showArchivedExpenses ? 'Active expenses' : 'Archived expenses'}</button>{!showArchivedExpenses && <button className="finance-primary-button" onClick={() => setModal({ kind: 'expense' })}>＋ Record expense</button>}</div></div>
        <div className="finance-record-filters"><label className="finance-record-search"><span className="visually-hidden">Search expenses</span><input onChange={(e) => setSearch(e.target.value)} placeholder="Search title, vendor, project..." value={search} /></label><label htmlFor="expense-filter-project"><span className="visually-hidden">Filter expenses by project</span><select id="expense-filter-project" onChange={(e) => setProjectFilter(e.target.value)} value={projectFilter}><option>All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label htmlFor="expense-filter-category"><span className="visually-hidden">Filter by expense category</span><select id="expense-filter-category" onChange={(e) => setCategoryFilter(e.target.value)} value={categoryFilter}><option>All categories</option>{expenseCategories.map((category) => <option key={category}>{category}</option>)}</select></label><label htmlFor="expense-sort"><span className="visually-hidden">Sort expenses</span><select id="expense-sort" onChange={(e) => setExpenseSort(e.target.value as typeof expenseSort)} value={expenseSort}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="amount-high">Amount: high to low</option><option value="title">Title A–Z</option></select></label><label htmlFor="expense-date-from"><span className="visually-hidden">Expenses from date</span><input id="expense-date-from" onChange={(e) => setExpenseDateFrom(e.target.value)} type="date" value={expenseDateFrom} /></label><label htmlFor="expense-date-to"><span className="visually-hidden">Expenses through date</span><input id="expense-date-to" onChange={(e) => setExpenseDateTo(e.target.value)} type="date" value={expenseDateTo} /></label></div>
        {expenseRows.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Expense</th><th>Category</th><th>Project / vendor</th><th>Date</th><th>Method</th><th>Amount</th><th>Action</th></tr></thead><tbody>{expenseRows.map((expense) => <tr key={expense.id}><td><button className="finance-row-link" onClick={() => setModal({ kind: 'expense-details', expense })}>{expense.title}</button><small>{expense.id.slice(-8)}</small></td><td>{expense.category}</td><td>{projectName(expense.projectId ?? '', projects)}<small>{expense.vendor ?? 'Business-wide'}</small></td><td>{formatDate(expense.expenseDate)}</td><td>{expense.method}</td><td>{money(expense.amount, expense.currency ?? 'USD')}</td><td>{!expense.archivedAt && <><button className="finance-row-link" onClick={() => setModal({ kind: 'expense', expense })}>Edit</button><button className="finance-row-link destructive" onClick={() => setModal({ kind: 'archive-expense', expense })}>Archive</button></>}</td></tr>)}</tbody></table></div> : <div className="finance-empty-state"><h3>{showArchivedExpenses ? 'No archived expenses' : expenses.length ? 'No expenses match these filters' : 'No expenses recorded'}</h3><p>Record actual business costs; amounts entered here are manually recorded in MongoDB.</p>{!showArchivedExpenses && <button className="finance-primary-button" onClick={() => setModal({ kind: 'expense' })}>＋ Record first expense</button>}</div>}
        <div className="finance-expense-total">Filtered expense total <strong>{money(recordedExpenses(expenseRows, expenseDateFrom || expenseDateTo ? { startDate: expenseDateFrom || '0000-01-01', endDate: expenseDateTo || '9999-12-31' } : undefined))}</strong></div>
      </section>}

      {modal?.kind === 'payment' && <PaymentForm clients={clients} initialSchedule={modal.schedule} onCancel={() => setModal(null)} onSave={savePayment} payment={modal.payment} payments={payments} projects={projects} schedules={schedules} transactionType={modal.payment?.transactionType ?? modal.transactionType ?? 'Receipt'} refundOf={modal.refundOf} />}
      {modal?.kind === 'schedule' && <ScheduleForm clients={clients} onCancel={() => setModal(null)} onSave={saveSchedule} projects={projects} schedules={schedules} />}
      {modal?.kind === 'expense' && <ExpenseForm expense={modal.expense} onCancel={() => setModal(null)} onSave={saveExpense} projects={projects} />}
      {modal?.kind === 'payment-details' && <PaymentDetailsDialog canRefund={availableRefundAmount(modal.payment, payments) > 0} clients={clients} onCancel={() => setModal(null)} onEdit={() => setModal({ kind: 'payment', payment: modal.payment })} onRefund={() => setModal({ kind: 'payment', transactionType: 'Refund', refundOf: modal.payment })} onVoid={() => { setVoidReason(''); setModal({ kind: 'void-payment', payment: modal.payment }) }} payment={modal.payment} projects={projects} />}
      {modal?.kind === 'void-payment' && <FinanceDialog onCancel={() => setModal(null)} subtitle="AUDITABLE CORRECTION" title="Void this transaction"><div className="finance-confirm-content"><p>This transaction will be excluded from valid cash totals and schedule allocations. The record and reason remain in history.</p><label className="finance-field" htmlFor="void-reason"><span>Reason for voiding</span><textarea id="void-reason" onChange={(e) => setVoidReason(e.target.value)} rows={3} value={voidReason} /></label><footer className="finance-form-actions"><button className="finance-secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="finance-danger-button" onClick={confirmVoidPayment}>Void transaction</button></footer></div></FinanceDialog>}
      {modal?.kind === 'cancel-schedule' && <FinanceDialog onCancel={() => setModal(null)} subtitle="PAYMENT SCHEDULE" title="Cancel this schedule?"><div className="finance-confirm-content"><p>{modal.schedule.kind} · {money(modal.schedule.expectedAmount)} due {formatDate(modal.schedule.dueDate)}. Any linked recorded receipts remain in the payment ledger and are not erased.</p><footer className="finance-form-actions"><button className="finance-secondary-button" onClick={() => setModal(null)}>Keep schedule</button><button className="finance-danger-button" onClick={cancelSchedule}>Cancel schedule</button></footer></div></FinanceDialog>}
      {modal?.kind === 'archive-expense' && <FinanceDialog onCancel={() => setModal(null)} subtitle="BUSINESS EXPENSE" title="Archive this expense?"><div className="finance-confirm-content"><p>{modal.expense.title} · {money(modal.expense.amount)}. It will be excluded from active totals and retained in the archived list with its audit history.</p><footer className="finance-form-actions"><button className="finance-secondary-button" onClick={() => setModal(null)}>Keep expense</button><button className="finance-danger-button" onClick={confirmArchiveExpense}>Archive expense</button></footer></div></FinanceDialog>}
      {modal?.kind === 'expense-details' && <ExpenseDetailsDialog expense={modal.expense} onCancel={() => setModal(null)} onEdit={() => setModal({ kind: 'expense', expense: modal.expense })} projects={projects} />}
    </div>
  )
}

function PaymentDetailsDialog({ payment, clients, projects, onCancel, onEdit, onVoid, onRefund, canRefund }: { payment: ClientPayment; clients: Client[]; projects: Project[]; onCancel: () => void; onEdit: () => void; onVoid: () => void; onRefund: () => void; canRefund: boolean }) {
  return <FinanceDialog onCancel={onCancel} subtitle={`MANUALLY RECORDED ${payment.transactionType.toUpperCase()}`} title="Payment details"><div className="finance-details"><dl><div><dt>Transaction ID</dt><dd>{payment.id}</dd></div><div><dt>Type</dt><dd>{payment.transactionType}</dd></div><div><dt>Client</dt><dd>{clientName(payment.clientId, clients)}</dd></div><div><dt>Project</dt><dd>{projectName(payment.projectId, projects)}</dd></div><div><dt>Amount</dt><dd>{payment.transactionType === 'Refund' ? '−' : ''}{money(payment.amount)}</dd></div>{payment.refundOfPaymentId && <div><dt>Refund of transaction</dt><dd>{payment.refundOfPaymentId}</dd></div>}<div><dt>Payment date</dt><dd>{formatDate(payment.paymentDate)}</dd></div><div><dt>Method / reference</dt><dd>{payment.method}{payment.reference ? ` · ${payment.reference}` : ''}</dd></div><div><dt>Schedule allocation</dt><dd>{payment.allocation ? money(payment.allocation.amount) : 'Unallocated'}</dd></div><div><dt>Recorded by</dt><dd>{payment.recordedBy}</dd></div><div><dt>Status</dt><dd>{payment.status}{payment.voidReason ? ` · ${payment.voidReason}` : ''}</dd></div>{payment.notes && <div><dt>Notes</dt><dd>{payment.notes}</dd></div>}</dl><h3>Audit history</h3><ul className="finance-audit-list">{payment.auditHistory.map((entry) => <li key={entry.id}><strong>{entry.action}</strong><span>{entry.details}</span><small>{formatTimestamp(entry.createdAt)} · {entry.recordedBy}</small></li>)}</ul><footer className="finance-form-actions">{payment.status === 'Recorded' && <><button className="finance-secondary-button" onClick={onEdit}>Edit details</button>{payment.transactionType === 'Receipt' && canRefund && <button className="finance-secondary-button" onClick={onRefund}>Record refund</button>}<button className="finance-danger-button" onClick={onVoid}>Void transaction</button></>}<button className="finance-primary-button" onClick={onCancel}>Done</button></footer></div></FinanceDialog>
}

function ExpenseDetailsDialog({ expense, projects, onCancel, onEdit }: { expense: BusinessExpense; projects: Project[]; onCancel: () => void; onEdit: () => void }) {
  return <FinanceDialog onCancel={onCancel} subtitle="EXPENSE RECORD" title={expense.title}><div className="finance-details"><dl><div><dt>Amount</dt><dd>{money(expense.amount)}</dd></div><div><dt>Category</dt><dd>{expense.category}</dd></div><div><dt>Date</dt><dd>{formatDate(expense.expenseDate)}</dd></div><div><dt>Payment method</dt><dd>{expense.method}</dd></div><div><dt>Project</dt><dd>{projectName(expense.projectId ?? '', projects)}</dd></div><div><dt>Vendor</dt><dd>{expense.vendor ?? 'Not provided'}</dd></div><div><dt>Receipt reference</dt><dd>{expense.receiptReference ?? 'No file attached'}</dd></div><div><dt>Recorded by</dt><dd>{expense.recordedBy}</dd></div>{expense.notes && <div><dt>Notes</dt><dd>{expense.notes}</dd></div>}</dl><h3>Audit history</h3><ul className="finance-audit-list">{expense.auditHistory.map((entry) => <li key={entry.id}><strong>{entry.action}</strong><span>{entry.details}</span><small>{formatTimestamp(entry.createdAt)} · {entry.recordedBy}</small></li>)}</ul><footer className="finance-form-actions">{!expense.archivedAt && <button className="finance-secondary-button" onClick={onEdit}>Edit expense</button>}<button className="finance-primary-button" onClick={onCancel}>Done</button></footer></div></FinanceDialog>
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not available' : formatAppDate(date, { dateStyle: 'medium', timeStyle: 'short' })
}
