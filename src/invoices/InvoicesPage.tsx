import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import type { Client } from '../clients/clientTypes'
import type { ClientPayment, PaymentInput, PaymentMethod } from '../finance/financeTypes'
import { paymentMethods } from '../finance/financeTypes'
import { projectPartners, type Project, type ProjectPartner } from '../projects/projectTypes'
import { dateInAppTimeZone, formatDate as formatAppDate } from '../utils/formatting'
import {
  calculateInvoiceTotals,
  formatMinorUnits,
  invoicePaymentState,
  issuedInvoiceTotalMinor,
  invoiceReceivableMinor,
  parseMinorUnits,
  withInvoicePaymentState,
} from './invoiceCalculations'
import {
  discountTypes,
  invoiceCurrencies,
  invoiceStatuses,
  type Invoice,
  type InvoiceAuditEntry,
  type InvoiceCurrency,
  type InvoiceDiscountType,
  type InvoiceInput,
  type InvoiceLineItem,
  type InvoiceTaxEntry,
  type InvoiceWithPaymentState,
} from './invoiceTypes'
import './invoices.css'

type Props = {
  initialInvoiceId?: string | null
  onInitialInvoiceOpened?: () => void
  onOpenClient?: (clientId: string) => void
  onOpenProject?: (projectId: string) => void
}

type LineDraft = {
  id: string
  description: string
  quantity: string
  unitPrice: string
}

type TaxDraft = {
  id: string
  name: string
  rate: string
}

type EditorValues = {
  clientId: string
  projectId: string
  issueDate: string
  dueDate: string
  lines: LineDraft[]
  discountType: '' | InvoiceDiscountType
  discountValue: string
  taxes: TaxDraft[]
  paymentTerms: string
  notes: string
  termsOfService: string
  currency: InvoiceCurrency
  issuedBy: ProjectPartner
}

type ModalState =
  | { kind: 'editor'; invoice?: Invoice }
  | { kind: 'details'; invoice: Invoice }
  | { kind: 'issue-confirm'; invoice: Invoice }
  | { kind: 'void-confirm'; invoice: Invoice }
  | { kind: 'payment'; invoice: Invoice }
  | null

type InvoiceFilters = {
  status: string
  clientId: string
  projectId: string
  issueFrom: string
  issueTo: string
  dueFrom: string
  dueTo: string
  search: string
  sort: 'newest' | 'due-date' | 'amount' | 'number'
}

const today = () => localDateString(new Date())
function invoiceAudit(action: string, details: string, recordedBy: ProjectPartner): InvoiceAuditEntry {
  return { id: `invoice-audit-${crypto.randomUUID()}`, action, details, createdAt: new Date().toISOString(), recordedBy }
}
const emptyLine = (): LineDraft => ({ id: `line-${crypto.randomUUID()}`, description: '', quantity: '1', unitPrice: '' })
const emptyValues = (): EditorValues => {
  const issueDate = today()
  const due = new Date()
  due.setDate(due.getDate() + 30)
  return {
    clientId: '',
    projectId: '',
    issueDate,
    dueDate: localDateString(due),
    lines: [emptyLine()],
    discountType: '',
    discountValue: '',
    taxes: [],
    paymentTerms: 'Net 30',
    notes: '',
    termsOfService: '',
    currency: 'INR',
    issuedBy: 'Jordan Miller',
  }
}

function localDateString(date: Date): string {
  return dateInAppTimeZone(date)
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

function clientName(id: string, clients: Client[]): string {
  return clients.find((client) => client.id === id)?.companyName
    || clients.find((client) => client.id === id)?.contactName
    || 'Client unavailable'
}

function projectName(id: string | undefined, projects: Project[]): string {
  return id ? projects.find((project) => project.id === id)?.name ?? 'Project unavailable' : 'No linked project'
}

function invoiceStatus(invoice: InvoiceWithPaymentState): string {
  return invoice.status
}

function mapEditorValues(invoice: Invoice): EditorValues {
  return {
    clientId: invoice.clientId,
    projectId: invoice.projectId ?? '',
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    lines: invoice.lineItems.map((line) => ({
      id: line.id,
      description: line.description,
      quantity: String(line.quantityMilliUnits / 1000),
      unitPrice: (line.unitPriceMinor / 100).toFixed(2),
    })),
    discountType: invoice.discount?.type ?? '',
    discountValue: invoice.discount
      ? invoice.discount.type === 'Percentage'
        ? (invoice.discount.value / 100).toFixed(2)
        : (invoice.discount.value / 100).toFixed(2)
      : '',
    taxes: invoice.taxes.map((tax) => ({ id: tax.id, name: tax.name, rate: (tax.rateBasisPoints / 100).toFixed(2) })),
    paymentTerms: invoice.paymentTerms,
    notes: invoice.notes,
    termsOfService: invoice.termsOfService,
    currency: invoice.currency,
    issuedBy: invoice.issuedBy,
  }
}

function buildInvoiceInput(values: EditorValues): { input?: InvoiceInput; error?: string } {
  if (!values.clientId) return { error: 'Select a client.' }
  if (!parseLocalDate(values.issueDate) || !parseLocalDate(values.dueDate)) return { error: 'Enter valid issue and due dates.' }
  if (values.dueDate < values.issueDate) return { error: 'The due date cannot be before the issue date.' }
  if (!values.paymentTerms.trim()) return { error: 'Enter payment terms.' }
  if (!values.lines.length) return { error: 'Add at least one line item.' }
  const lineItems: InvoiceLineItem[] = []
  for (const [index, line] of values.lines.entries()) {
    const quantity = Number(line.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0 || !/^\d+(?:\.\d{1,3})?$/.test(line.quantity.trim())) {
      return { error: `Line ${index + 1}: quantity must be positive with up to 3 decimal places.` }
    }
    const quantityMilliUnits = Math.round(quantity * 1000)
    const unitPriceMinor = parseMinorUnits(line.unitPrice, values.currency)
    if (unitPriceMinor === undefined) return { error: `Line ${index + 1}: enter a non-negative unit price with up to 2 decimal places.` }
    if (quantityMilliUnits > 100_000_000 || unitPriceMinor > 100_000_000 || values.lines.length > 50) {
      return { error: `Line ${index + 1}: quantity or unit price exceeds the supported demo limit.` }
    }
    if (!line.description.trim()) return { error: `Line ${index + 1}: enter a description.` }
    lineItems.push({ id: line.id, description: line.description.trim(), quantityMilliUnits, unitPriceMinor })
  }
  const subtotalMinor = calculateInvoiceTotals({ lineItems, currency: values.currency, taxes: [], discount: undefined }).subtotalMinor
  if (!Number.isSafeInteger(subtotalMinor)) return { error: 'Invoice subtotal exceeds the supported safe calculation range.' }
  let discount: InvoiceInput['discount']
  if (values.discountType) {
    if (!values.discountValue.trim()) return { error: 'Enter the discount amount or rate.' }
    if (values.discountType === 'Percentage') {
      if (!/^\d+(?:\.\d{1,2})?$/.test(values.discountValue) || Number(values.discountValue) < 0 || Number(values.discountValue) > 100) {
        return { error: 'Discount percentage must be between 0 and 100 with up to 2 decimal places.' }
      }
      discount = { type: 'Percentage', value: Math.round(Number(values.discountValue) * 100) }
    } else {
      const value = parseMinorUnits(values.discountValue, values.currency)
      if (value === undefined || value > subtotalMinor) return { error: 'Fixed discount must be valid and cannot exceed the subtotal.' }
      discount = { type: 'Fixed amount', value }
    }
  }
  const taxes: InvoiceTaxEntry[] = []
  if (values.taxes.length > 10) return { error: 'A draft can include no more than 10 separately configured taxes.' }
  for (const [index, tax] of values.taxes.entries()) {
    if (!tax.name.trim()) return { error: `Tax ${index + 1}: enter a tax label.` }
    if (!/^\d+(?:\.\d{1,2})?$/.test(tax.rate) || Number(tax.rate) < 0 || Number(tax.rate) > 100) {
      return { error: `Tax ${index + 1}: rate must be between 0 and 100 with up to 2 decimal places.` }
    }
    taxes.push({ id: tax.id, name: tax.name.trim(), rateBasisPoints: Math.round(Number(tax.rate) * 100) })
  }
  const totals = calculateInvoiceTotals({ lineItems, currency: values.currency, discount, taxes })
  if (!Number.isSafeInteger(totals.totalMinor) || !Number.isSafeInteger(totals.taxTotalMinor)) {
    return { error: 'Invoice total exceeds the supported safe calculation range.' }
  }
  const input: InvoiceInput = {
    clientId: values.clientId,
    ...(values.projectId ? { projectId: values.projectId } : {}),
    issueDate: values.issueDate,
    dueDate: values.dueDate,
    lineItems,
    ...totals,
    ...(discount ? { discount } : {}),
    taxes,
    currency: values.currency,
    paymentTerms: values.paymentTerms.trim(),
    notes: values.notes.trim(),
    termsOfService: values.termsOfService.trim(),
    issuedBy: values.issuedBy,
  }
  return { input }
}

function useInvoiceDialog(onCancel: () => void): void {
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = document.querySelector<HTMLElement>('.invoice-modal')
    if (!dialog) return
    dialog.querySelector<HTMLElement>('button, input, select, textarea')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]'))
      if (!items.length) return
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault()
        items[items.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
        event.preventDefault()
        items[0].focus()
      }
    }
    dialog.addEventListener('keydown', onKeyDown)
    return () => {
      dialog.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [])
}

function InvoiceDialog({ title, children, onCancel, locked = false }: { title: string; children: ReactNode; onCancel: () => void; locked?: boolean }) {
  const cancel = locked ? () => {} : onCancel
  useInvoiceDialog(cancel)
  return <div className="invoice-modal-backdrop" onMouseDown={(event) => { if (!locked && event.target === event.currentTarget) cancel() }}><section aria-labelledby="invoice-modal-title" aria-modal="true" className="invoice-modal" role="dialog"><header className="invoice-modal-header"><h2 id="invoice-modal-title">{title}</h2><button aria-label="Close dialog" className="invoice-close" disabled={locked} onClick={cancel} type="button">×</button></header>{children}</section></div>
}

function InvoiceEditor({
  invoice,
  clients,
  projects,
  onCancel,
  onSave,
}: {
  invoice?: Invoice
  clients: Client[]
  projects: Project[]
  onCancel: () => void
  onSave: (input: InvoiceInput, issue: boolean) => Promise<boolean>
}) {
  const [values, setValues] = useState<EditorValues>(() => invoice ? mapEditorValues(invoice) : emptyValues())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const linkedProjects = projects.filter((project) => clients.find((client) => client.id === values.clientId)?.linkedProjectIds.includes(project.id))
  const parsedLines = values.lines.map((line) => {
    const quantity = Number(line.quantity)
    const unitPriceMinor = parseMinorUnits(line.unitPrice, values.currency) ?? 0
    const quantityMilliUnits = Math.round(quantity * 1000)
    return {
      id: line.id,
      description: line.description,
      quantityMilliUnits: Number.isSafeInteger(quantityMilliUnits) && quantityMilliUnits > 0 && quantityMilliUnits <= 100_000_000 ? quantityMilliUnits : 0,
      unitPriceMinor,
    }
  })
  const discount = values.discountType && values.discountValue
    ? values.discountType === 'Percentage'
      ? { type: values.discountType, value: /^\d+(?:\.\d{1,2})?$/.test(values.discountValue) && Number(values.discountValue) <= 100 ? Math.round(Number(values.discountValue) * 100) : 0 }
      : { type: values.discountType, value: parseMinorUnits(values.discountValue, values.currency) ?? 0 }
    : undefined
  const taxes: InvoiceTaxEntry[] = values.taxes.map((tax) => ({
    id: tax.id,
    name: tax.name,
    rateBasisPoints: /^\d+(?:\.\d{1,2})?$/.test(tax.rate) && Number(tax.rate) <= 100 ? Math.round(Number(tax.rate) * 100) : 0,
  }))
  const totals = calculateInvoiceTotals({ lineItems: parsedLines, currency: values.currency, discount, taxes })
  const setField = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }))
    setError('')
  }
  const submit = async (issue: boolean) => {
    if (savingRef.current) return
    const result = buildInvoiceInput(values)
    if (!result.input) {
      setError(result.error ?? 'Check the invoice details.')
      return
    }
    if (issue && result.input.totalMinor <= 0) {
      setError('The invoice total must be positive before it can be issued.')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      if (!await onSave(result.input, issue)) setError('The invoice could not be saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The invoice could not be saved.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return <InvoiceDialog locked={saving} onCancel={onCancel} title={invoice ? `Edit draft · ${invoice.invoiceNumber}` : 'Create invoice'}>
    <form className="invoice-editor" onSubmit={(event: FormEvent) => event.preventDefault()} noValidate>
      <div className="invoice-form-grid">
        <label className="invoice-field invoice-span" htmlFor="invoice-client"><span>Client *</span><select id="invoice-client" onChange={(event) => { setValues((current) => ({ ...current, clientId: event.target.value, projectId: '' })); setError('') }} value={values.clientId}><option value="">Select a CRM client</option>{clients.filter((client) => client.status !== 'Archived').map((client) => <option key={client.id} value={client.id}>{client.companyName || client.contactName}{client.companyName && client.companyName !== client.contactName ? ` · ${client.contactName}` : ''}</option>)}</select></label>
        <label className="invoice-field" htmlFor="invoice-project"><span>Linked project</span><select id="invoice-project" onChange={(event) => setField('projectId', event.target.value)} value={values.projectId}><option value="">No project</option>{linkedProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><small>Only projects linked to the selected client are listed.</small></label>
        <label className="invoice-field" htmlFor="invoice-currency"><span>Currency</span><select id="invoice-currency" onChange={(event) => setField('currency', event.target.value as InvoiceCurrency)} value={values.currency}>{values.currency === 'USD' && <option value="USD">USD · Legacy invoice</option>}{invoiceCurrencies.map((currency) => <option key={currency}>{currency}</option>)}</select><small>New invoices use INR. Legacy invoices retain their recorded currency.</small></label>
        <label className="invoice-field" htmlFor="invoice-issue-date"><span>Issue date *</span><input id="invoice-issue-date" onChange={(event) => setField('issueDate', event.target.value)} type="date" value={values.issueDate} /></label>
        <label className="invoice-field" htmlFor="invoice-due-date"><span>Payment due date *</span><input id="invoice-due-date" onChange={(event) => setField('dueDate', event.target.value)} type="date" value={values.dueDate} /></label>
        <label className="invoice-field invoice-span" htmlFor="invoice-partner"><span>Issuing partner</span><select id="invoice-partner" onChange={(event) => setField('issuedBy', event.target.value as ProjectPartner)} value={values.issuedBy}>{projectPartners.map((partner) => <option key={partner}>{partner}</option>)}</select></label>
      </div>

      <section className="invoice-line-editor">
        <header><div><h3>Line items</h3><p>Quantity and unit price are calculated in currency minor units.</p></div><button className="invoice-secondary-button" onClick={() => setField('lines', [...values.lines, emptyLine()])} type="button">＋ Add line</button></header>
        {values.lines.map((line, index) => <div className="invoice-line-row" key={line.id}>
          <label className="invoice-field invoice-line-description" htmlFor={`line-description-${line.id}`}><span>Description *</span><input id={`line-description-${line.id}`} onChange={(event) => setField('lines', values.lines.map((item) => item.id === line.id ? { ...item, description: event.target.value } : item))} value={line.description} /></label>
          <label className="invoice-field invoice-line-quantity" htmlFor={`line-quantity-${line.id}`}><span>Qty *</span><input id={`line-quantity-${line.id}`} inputMode="decimal" onChange={(event) => setField('lines', values.lines.map((item) => item.id === line.id ? { ...item, quantity: event.target.value } : item))} value={line.quantity} /></label>
          <label className="invoice-field invoice-line-price" htmlFor={`line-price-${line.id}`}><span>Unit price *</span><input id={`line-price-${line.id}`} inputMode="decimal" onChange={(event) => setField('lines', values.lines.map((item) => item.id === line.id ? { ...item, unitPrice: event.target.value } : item))} value={line.unitPrice} /></label>
          <strong className="invoice-line-total">{formatMinorUnits(Number((BigInt(parsedLines[index].quantityMilliUnits) * BigInt(parsedLines[index].unitPriceMinor) + 500n) / 1000n), values.currency)}</strong>
          {values.lines.length > 1 && <button aria-label={`Remove line ${index + 1}`} className="invoice-remove-line" onClick={() => setField('lines', values.lines.filter((item) => item.id !== line.id))} type="button">×</button>}
        </div>)}
      </section>

      <section className="invoice-tax-discount-grid">
        <div className="invoice-adjustment">
          <h3>Discount</h3>
          <label className="invoice-field" htmlFor="invoice-discount-type"><span>Discount type</span><select id="invoice-discount-type" onChange={(event) => setField('discountType', event.target.value as EditorValues['discountType'])} value={values.discountType}><option value="">No discount</option>{discountTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          {values.discountType && <label className="invoice-field" htmlFor="invoice-discount-value"><span>{values.discountType === 'Percentage' ? 'Rate (%)' : `Amount (${values.currency})`}</span><input id="invoice-discount-value" inputMode="decimal" onChange={(event) => setField('discountValue', event.target.value)} value={values.discountValue} /></label>}
        </div>
        <div className="invoice-adjustment">
          <header><h3>Taxes</h3><button className="invoice-text-button" onClick={() => setField('taxes', [...values.taxes, { id: `tax-${crypto.randomUUID()}`, name: '', rate: '' }])} type="button">＋ Add tax</button></header>
          {values.taxes.length ? values.taxes.map((tax) => <div className="invoice-tax-row" key={tax.id}><label className="invoice-field" htmlFor={`tax-name-${tax.id}`}><span>Tax label</span><input id={`tax-name-${tax.id}`} onChange={(event) => setField('taxes', values.taxes.map((item) => item.id === tax.id ? { ...item, name: event.target.value } : item))} value={tax.name} /></label><label className="invoice-field" htmlFor={`tax-rate-${tax.id}`}><span>Rate (%)</span><input id={`tax-rate-${tax.id}`} inputMode="decimal" onChange={(event) => setField('taxes', values.taxes.map((item) => item.id === tax.id ? { ...item, rate: event.target.value } : item))} value={tax.rate} /></label><button aria-label={`Remove tax ${tax.name || 'entry'}`} className="invoice-remove-line" onClick={() => setField('taxes', values.taxes.filter((item) => item.id !== tax.id))} type="button">×</button></div>) : <p className="invoice-muted">No tax applied. Tax rules are entered by the user; no jurisdictional rate is assumed.</p>}
        </div>
      </section>

      <div className="invoice-total-preview" aria-live="polite">
        <span>Subtotal <strong>{formatMinorUnits(totals.subtotalMinor, values.currency)}</strong></span>
        {totals.discountMinor > 0 && <span>Discount <strong>−{formatMinorUnits(totals.discountMinor, values.currency)}</strong></span>}
        {values.taxes.map((tax, index) => <span key={tax.id}>{tax.name || `Tax ${index + 1}`} ({tax.rate || '0'}%) <strong>{formatMinorUnits(Math.round(Math.max(0, totals.subtotalMinor - totals.discountMinor) * (taxes[index].rateBasisPoints / 10000)), values.currency)}</strong></span>)}
        <span className="invoice-grand-total">Total <strong>{formatMinorUnits(totals.totalMinor, values.currency)}</strong></span>
      </div>
      <div className="invoice-form-grid">
        <label className="invoice-field" htmlFor="invoice-payment-terms"><span>Payment terms *</span><input id="invoice-payment-terms" onChange={(event) => setField('paymentTerms', event.target.value)} placeholder="e.g. Due on receipt, Net 30" value={values.paymentTerms} /></label>
        <label className="invoice-field" htmlFor="invoice-notes"><span>Notes</span><textarea id="invoice-notes" onChange={(event) => setField('notes', event.target.value)} rows={2} value={values.notes} /></label>
        <label className="invoice-field invoice-span" htmlFor="invoice-terms"><span>Terms of service</span><textarea id="invoice-terms" onChange={(event) => setField('termsOfService', event.target.value)} rows={2} value={values.termsOfService} /></label>
      </div>
      <p className="invoice-settings-note">Business address, registration details, payment instructions, and currency settings are not configured in this demo workspace.</p>
      {error && <p className="invoice-error" role="alert">{error}</p>}
      <footer className="invoice-form-actions"><button className="invoice-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="invoice-secondary-button" disabled={saving} onClick={() => void submit(false)} type="button">{saving ? 'Saving…' : 'Save draft'}</button><button className="invoice-primary-button" disabled={saving} onClick={() => void submit(true)} type="button">{saving ? 'Saving…' : 'Save & issue'}</button></footer>
    </form>
  </InvoiceDialog>
}

function InvoicePaymentForm({
  invoice,
  clients,
  projects,
  payments,
  onCancel,
  onSave,
}: {
  invoice: Invoice
  clients: Client[]
  projects: Project[]
  payments: ClientPayment[]
  onCancel: () => void
  onSave: (input: PaymentInput, idempotencyKey: string) => Promise<boolean>
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer')
  const [recordedBy, setRecordedBy] = useState<ProjectPartner>(invoice.issuedBy)
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const remainingMinor = invoicePaymentState(invoice, payments, today()).balanceMinor

  return <InvoiceDialog onCancel={onCancel} title={`Record payment · ${invoice.invoiceNumber}`}>
    <form className="invoice-editor invoice-payment-form" onSubmit={async (event) => {
      event.preventDefault()
      const parsed = parseMinorUnits(amount, invoice.currency)
      if (parsed === undefined || parsed <= 0) { setError('Enter a positive amount with valid currency precision.'); return }
      if (parsed > remainingMinor) { setError(`Payment exceeds the invoice balance of ${formatMinorUnits(remainingMinor, invoice.currency)}.`); return }
      if (!parseLocalDate(date)) { setError('Enter a valid payment date.'); return }
      const client = clients.find((item) => item.id === invoice.clientId)
      if (!client) { setError('The invoice client is no longer available.'); return }
      if (savingRef.current) return
      savingRef.current = true
      setSaving(true)
      try {
        if (!await onSave({
          transactionType: 'Receipt',
          currency: invoice.currency,
          invoiceId: invoice.id,
          clientId: invoice.clientId,
          projectId: invoice.projectId ?? '',
          amount: parsed / 100,
          paymentDate: date,
          method,
          recordedBy,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
        }, idempotencyKey)) setError('The payment could not be added to the Finance ledger.')
      } finally {
        savingRef.current = false
        setSaving(false)
      }
    }} noValidate>
      <p className="invoice-payment-balance">Outstanding invoice balance: <strong>{formatMinorUnits(remainingMinor, invoice.currency)}</strong></p>
      <label className="invoice-field" htmlFor="invoice-payment-amount"><span>Amount received</span><input id="invoice-payment-amount" inputMode="decimal" onChange={(event) => setAmount(event.target.value)} value={amount} /></label>
      <label className="invoice-field" htmlFor="invoice-payment-date"><span>Payment date</span><input id="invoice-payment-date" onChange={(event) => setDate(event.target.value)} type="date" value={date} /></label>
      <label className="invoice-field" htmlFor="invoice-payment-method"><span>Payment method</span><select id="invoice-payment-method" onChange={(event) => setMethod(event.target.value as PaymentMethod)} value={method}>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="invoice-field" htmlFor="invoice-payment-partner"><span>Recorded by</span><select id="invoice-payment-partner" onChange={(event) => setRecordedBy(event.target.value as ProjectPartner)} value={recordedBy}>{projectPartners.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="invoice-field invoice-span" htmlFor="invoice-payment-reference"><span>Reference (optional)</span><input id="invoice-payment-reference" onChange={(event) => setReference(event.target.value)} value={reference} /></label>
      <p className="invoice-settings-note invoice-span">This adds a manual receipt to the existing Finance payment ledger. It does not process or verify money.</p>
      {error && <p className="invoice-error invoice-span" role="alert">{error}</p>}
      <footer className="invoice-form-actions invoice-span"><button className="invoice-secondary-button" disabled={saving} onClick={onCancel} type="button">Cancel</button><button className="invoice-primary-button" disabled={saving} type="submit">{saving ? 'Saving...' : 'Record payment'}</button></footer>
      <span className="visually-hidden">Currently paid {formatMinorUnits(invoice.totalMinor - remainingMinor, invoice.currency)}.</span>
      <span className="visually-hidden">{projectName(invoice.projectId, projects)}</span>
    </form>
  </InvoiceDialog>
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`invoice-status-badge ${status.toLowerCase().replace(/\s+/g, '-')}`}>{status}</span>
}

function InvoiceDocument({
  invoice,
  client,
  project,
  payments,
  onClose,
  onEdit,
  onIssue,
  onVoid,
  onPayment,
  onOpenClient,
  onOpenProject,
}: {
  invoice: InvoiceWithPaymentState
  client?: Client
  project?: Project
  payments: ClientPayment[]
  onClose: () => void
  onEdit: () => void
  onIssue: () => void
  onVoid: () => void
  onPayment: () => void
  onOpenClient?: (clientId: string) => void
  onOpenProject?: (projectId: string) => void
}) {
  return <InvoiceDialog onCancel={onClose} title={`Invoice ${invoice.invoiceNumber}`}>
    <article className="invoice-document">
      <header className="invoice-document-brand"><div><span className="invoice-brand-mark">T</span><strong>Team UP</strong><small>Business invoice</small></div><div className="invoice-document-business"><strong>Business details not configured</strong><span>Set the legal business name, address, and registration details in Settings when available.</span></div></header>
      <div className="invoice-document-title"><div><p>INVOICE</p><h1>{invoice.invoiceNumber}</h1></div><StatusBadge status={invoice.status} /></div>
      <section className="invoice-parties"><div><h2>Bill to</h2><strong>{client?.companyName || client?.contactName || 'Client unavailable'}</strong>{client?.companyName && <span>{client.contactName}</span>}{client?.address && <span>{client.address}</span>}{client?.email && <span>{client.email}</span>}{client?.phone && <span>{client.phone}</span>}<button className="invoice-document-link" onClick={onOpenClient ? () => onOpenClient(invoice.clientId) : undefined} type="button">Open client profile</button></div><dl><div><dt>Issue date</dt><dd>{formatDate(invoice.issueDate)}</dd></div><div><dt>Due date</dt><dd>{formatDate(invoice.dueDate)}</dd></div><div><dt>Payment terms</dt><dd>{invoice.paymentTerms}</dd></div>{project && <div><dt>Project</dt><dd><button className="invoice-document-link" onClick={onOpenProject ? () => onOpenProject(project.id) : undefined} type="button">{project.name}</button></dd></div>}<div><dt>Currency</dt><dd>{invoice.currency}</dd></div></dl></section>
      <div className="invoice-document-table-wrap"><table className="invoice-document-table"><thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{invoice.lineItems.map((line) => <tr key={line.id}><td>{line.description}</td><td>{(line.quantityMilliUnits / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })}</td><td>{formatMinorUnits(line.unitPriceMinor, invoice.currency)}</td><td>{formatMinorUnits(Number((BigInt(line.quantityMilliUnits) * BigInt(line.unitPriceMinor) + 500n) / 1000n), invoice.currency)}</td></tr>)}</tbody></table></div>
      <div className="invoice-document-totals"><div><span>Subtotal</span><strong>{formatMinorUnits(invoice.subtotalMinor, invoice.currency)}</strong></div>{invoice.discountMinor > 0 && <div><span>Discount{invoice.discount ? ` · ${invoice.discount.type === 'Percentage' ? `${(invoice.discount.value / 100).toFixed(2)}%` : 'fixed'}` : ''}</span><strong>−{formatMinorUnits(invoice.discountMinor, invoice.currency)}</strong></div>}{invoice.taxes.map((tax) => <div key={tax.id}><span>{tax.name} ({(tax.rateBasisPoints / 100).toFixed(2)}%)</span><strong>{formatMinorUnits(Math.round((invoice.subtotalMinor - invoice.discountMinor) * tax.rateBasisPoints / 10000), invoice.currency)}</strong></div>)}<div className="invoice-total-row"><span>Total</span><strong>{formatMinorUnits(invoice.totalMinor, invoice.currency)}</strong></div><div><span>Amount paid</span><strong>{formatMinorUnits(invoice.amountPaidMinor, invoice.currency)}</strong></div><div className="invoice-balance-row"><span>Balance due</span><strong>{formatMinorUnits(invoice.balanceMinor, invoice.currency)}</strong></div></div>
      <section className="invoice-history-section"><h2>Linked payment history</h2>{payments.filter((payment) => payment.invoiceId === invoice.id || payment.transactionType === 'Refund' && payments.some((receipt) => receipt.id === payment.refundOfPaymentId && receipt.invoiceId === invoice.id)).length ? <ul>{payments.filter((payment) => payment.invoiceId === invoice.id || payment.transactionType === 'Refund' && payments.some((receipt) => receipt.id === payment.refundOfPaymentId && receipt.invoiceId === invoice.id)).map((payment) => <li key={payment.id}><div><strong>{payment.transactionType}{payment.status === 'Voided' ? ' · Voided' : ''}</strong><small>{formatDate(payment.paymentDate)} · {payment.method} · Recorded by {payment.recordedBy}</small>{payment.reference && <small>Reference: {payment.reference}</small>}</div><b>{payment.transactionType === 'Refund' ? '−' : ''}{formatMinorUnits(Math.round(payment.amount * 100), invoice.currency)}</b></li>)}</ul> : <p>No linked payment transactions have been recorded.</p>}</section>
      <section className="invoice-history-section"><h2>Invoice audit history</h2><AuditList entries={invoice.auditHistory} /></section>
      <section className="invoice-document-footnotes">{invoice.notes && <div><h2>Notes</h2><p>{invoice.notes}</p></div>}{invoice.termsOfService && <div><h2>Terms of service</h2><p>{invoice.termsOfService}</p></div>}<div><h2>Payment instructions</h2><p>Payment instructions have not been configured for this workspace. Contact the business to confirm payment arrangements.</p></div></section>
      <footer className="invoice-document-footer">Issued by {invoice.issuedBy} · Generated from the Team UP demo workspace · No email has been sent.</footer>
      <div className="invoice-detail-actions"><button className="invoice-secondary-button" onClick={onClose}>Close</button><button className="invoice-secondary-button" onClick={() => window.print()}>Print / Save as PDF</button>{invoice.status === 'Draft' && <button className="invoice-secondary-button" onClick={onEdit}>Edit draft</button>}{invoice.status === 'Draft' && <button className="invoice-primary-button" onClick={onIssue}>Issue invoice</button>}{invoice.status !== 'Draft' && invoice.status !== 'Void' && invoice.balanceMinor > 0 && <button className="invoice-primary-button" onClick={onPayment}>Record payment</button>}{invoice.status !== 'Void' && <button className="invoice-danger-button" onClick={onVoid}>Void invoice</button>}</div>
    </article>
  </InvoiceDialog>
}

function AuditList({ entries }: { entries: InvoiceAuditEntry[] }) {
  return <ol className="invoice-audit-list">{entries.map((entry) => <li key={entry.id}><strong>{entry.action}</strong><span>{entry.details}</span><small>{formatAppDate(entry.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} · {entry.recordedBy}</small></li>)}</ol>
}

export default function InvoicesPage({ initialInvoiceId, onInitialInvoiceOpened, onOpenClient, onOpenProject }: Props) {
  const [clients, setClients] = useState<Client[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<ModalState>(null)
  const [notice, setNotice] = useState('')
  const [voidReason, setVoidReason] = useState('')
  const [filters, setFilters] = useState<InvoiceFilters>({ status: 'All statuses', clientId: 'All clients', projectId: 'All projects', issueFrom: '', issueTo: '', dueFrom: '', dueTo: '', search: '', sort: 'newest' })
  const todayDate = today()
  const rows = useMemo(() => invoices.map((invoice) => withInvoicePaymentState(invoice, payments, todayDate)), [invoices, payments, todayDate])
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
      setNotice(cause instanceof Error ? cause.message : 'Could not load invoice records.')
      return false
    } finally {
      setLoading(false)
    }
  }, [])
  useWorkspaceDataRefresh(refresh, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh invoice records.'))
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!initialInvoiceId || loading) return
    const invoice = invoices.find((item) => item.id === initialInvoiceId)
    if (invoice) setModal({ kind: 'details', invoice })
    onInitialInvoiceOpened?.()
  }, [initialInvoiceId, onInitialInvoiceOpened, invoices, loading])
  const invoiceCounts = useMemo(() => rows.reduce<Record<string, number>>((counts, invoice) => {
    counts[invoiceStatus(invoice)] = (counts[invoiceStatus(invoice)] ?? 0) + 1
    return counts
  }, {}), [rows])
  const visibleRows = rows.filter((invoice) => {
    const searchText = `${invoice.invoiceNumber} ${clientName(invoice.clientId, clients)} ${projectName(invoice.projectId, projects)}`.toLocaleLowerCase()
    if (filters.search.trim() && !searchText.includes(filters.search.trim().toLocaleLowerCase())) return false
    if (filters.status !== 'All statuses' && invoice.status !== filters.status) return false
    if (filters.clientId !== 'All clients' && invoice.clientId !== filters.clientId) return false
    if (filters.projectId !== 'All projects' && invoice.projectId !== filters.projectId) return false
    if (filters.issueFrom && invoice.issueDate < filters.issueFrom) return false
    if (filters.issueTo && invoice.issueDate > filters.issueTo) return false
    if (filters.dueFrom && invoice.dueDate < filters.dueFrom) return false
    if (filters.dueTo && invoice.dueDate > filters.dueTo) return false
    return true
  }).sort((a, b) => {
    if (filters.sort === 'due-date') return a.dueDate.localeCompare(b.dueDate)
    if (filters.sort === 'amount') return b.totalMinor - a.totalMinor
    if (filters.sort === 'number') return b.invoiceNumber.localeCompare(a.invoiceNumber)
    return b.createdAt.localeCompare(a.createdAt)
  })
  const issuedCount = (invoiceCounts.Issued ?? 0) + (invoiceCounts['Partially Paid'] ?? 0) + (invoiceCounts.Overdue ?? 0)
  const paidCount = invoiceCounts.Paid ?? 0
  const invoicedTotalMinor = issuedInvoiceTotalMinor(invoices)
  const receivableMinor = invoiceReceivableMinor(invoices, payments, todayDate)

  const saveDraft = async (input: InvoiceInput, issue: boolean): Promise<boolean> => {
    const timestamp = new Date().toISOString()
    try {
      let saved: Invoice
      if (modal?.kind === 'editor' && modal.invoice) {
        saved = await updateRecord<Invoice>('invoices', modal.invoice.id, {
          ...modal.invoice,
          ...input,
          status: 'Draft',
          updatedAt: timestamp,
          auditHistory: [invoiceAudit('Draft updated', 'Updated editable details and calculated totals.', input.issuedBy), ...modal.invoice.auditHistory],
        })
        setInvoices((current) => current.map((invoice) => invoice.id === saved.id ? saved : invoice))
      } else {
        const year = input.issueDate.slice(0, 4)
        const prefix = `INV-${year}-`
        let sequence = invoices.reduce((max, invoice) => {
          if (!invoice.invoiceNumber.startsWith(prefix)) return max
          const value = Number(invoice.invoiceNumber.slice(prefix.length))
          return Number.isSafeInteger(value) ? Math.max(max, value) : max
        }, 0) + 1
        let invoiceNumber = `${prefix}${String(sequence).padStart(4, '0')}`
        while (invoices.some((invoice) => invoice.invoiceNumber === invoiceNumber)) {
          sequence += 1
          invoiceNumber = `${prefix}${String(sequence).padStart(4, '0')}`
        }
        saved = await createRecord<Invoice>('invoices', {
          ...input,
          invoiceNumber,
          status: 'Draft',
          auditHistory: [invoiceAudit('Draft created', `Created ${invoiceNumber}.`, input.issuedBy)],
        })
        setInvoices((current) => [saved, ...current])
      }
      if (issue) setModal({ kind: 'issue-confirm', invoice: saved })
      else {
        setModal(null)
        setNotice(`Draft ${saved.invoiceNumber} saved.`)
      }
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this invoice.')
      return false
    }
  }
  const confirmIssue = async () => {
    if (modal?.kind !== 'issue-confirm') return
    const timestamp = new Date().toISOString()
    try {
      const updated = await updateRecord<Invoice>('invoices', modal.invoice.id, {
        ...modal.invoice,
        status: 'Issued',
        updatedAt: timestamp,
        auditHistory: [invoiceAudit('Issued', 'Invoice issued.', modal.invoice.issuedBy), ...modal.invoice.auditHistory],
      })
      setInvoices((current) => current.map((invoice) => invoice.id === updated.id ? updated : invoice))
      setModal(null)
      setNotice(`${updated.invoiceNumber} issued.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'The invoice could not be issued.')
    }
  }
  const confirmVoid = async () => {
    if (modal?.kind !== 'void-confirm') return
    if (!voidReason.trim()) {
      setNotice('Enter a reason before voiding this invoice.')
      return
    }
    const timestamp = new Date().toISOString()
    try {
      const updated = await updateRecord<Invoice>('invoices', modal.invoice.id, {
        ...modal.invoice,
        status: 'Void',
        updatedAt: timestamp,
        auditHistory: [invoiceAudit('Voided', voidReason.trim(), modal.invoice.issuedBy), ...modal.invoice.auditHistory],
      })
      setInvoices((current) => current.map((invoice) => invoice.id === updated.id ? updated : invoice))
      setVoidReason('')
      setModal(null)
      setNotice(`${updated.invoiceNumber} voided with an audit reason.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'The invoice could not be voided.')
    }
  }
  const savePayment = async (input: PaymentInput, idempotencyKey: string): Promise<boolean> => {
    if (modal?.kind !== 'payment') return false
    const state = invoicePaymentState(modal.invoice, payments, today())
    if (Math.round(input.amount * 100) > state.balanceMinor) return false
    try {
      const payment = await createRecord<ClientPayment>('payments', input, { idempotencyKey })
      setPayments((current) => [payment, ...current])
      setModal(null)
      setNotice('Payment recorded in the workspace transaction ledger. Invoice status is calculated from valid linked transactions.')
      return true
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not record this payment.')
      return false
    }
  }
  const openInvoiceDetails = (invoiceId: string) => {
    const invoice = invoices.find((item) => item.id === invoiceId)
    if (invoice) setModal({ kind: 'details', invoice })
  }

  return <div className="page-content invoices-page">
    <div className="invoice-demo-banner"><span className="demo-indicator" /> Invoice records are stored in the workspace database. Email and payment processing are not connected.</div>
    {notice && <div className="invoice-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    {loading && <p role="status">Loading invoice records…</p>}
    <header className="invoice-page-header"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Invoices</h1><p>Prepare, issue, and track client invoices alongside recorded payments.</p></div><button className="invoice-primary-button" onClick={() => setModal({ kind: 'editor' })}>＋ Create invoice</button></header>
    <section aria-label="Invoice summary" className="invoice-summary-grid">
      <article><span>Total invoices</span><strong>{rows.length}</strong></article>
      <article><span>Draft</span><strong>{invoiceCounts.Draft ?? 0}</strong></article>
      <article><span>Issued</span><strong>{issuedCount}</strong></article>
      <article><span>Paid</span><strong>{paidCount}</strong></article>
      <article><span>Partially paid</span><strong>{invoiceCounts['Partially Paid'] ?? 0}</strong></article>
      <article className="invoice-summary-alert"><span>Overdue</span><strong>{invoiceCounts.Overdue ?? 0}</strong></article>
      <article><span>Invoiced amount</span><strong>{formatMinorUnits(invoicedTotalMinor, 'INR')}</strong><small>Issued invoices only · excludes drafts and voids</small></article>
      <article className="invoice-summary-alert"><span>Outstanding balance</span><strong>{formatMinorUnits(receivableMinor, 'INR')}</strong><small>Unpaid balances on issued invoices</small></article>
    </section>
    <section className="invoice-list-panel panel">
      <header className="invoice-list-heading"><div><h2>Invoice register</h2><p>Search and filter invoices by status, client, project, and dates.</p></div><label className="invoice-sort" htmlFor="invoice-sort"><span>Sort by</span><select id="invoice-sort" onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value as InvoiceFilters['sort'] }))} value={filters.sort}><option value="newest">Newest</option><option value="due-date">Due date</option><option value="amount">Amount</option><option value="number">Invoice number</option></select></label></header>
      <div className="invoice-filters">
        <label className="invoice-search" htmlFor="invoice-search"><span className="visually-hidden">Search invoices</span><input id="invoice-search" onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Search invoice, client, project..." value={filters.search} /></label>
        <label htmlFor="invoice-filter-status"><span className="visually-hidden">Filter by invoice status</span><select id="invoice-filter-status" onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} value={filters.status}><option>All statuses</option>{invoiceStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label htmlFor="invoice-filter-client"><span className="visually-hidden">Filter by client</span><select id="invoice-filter-client" onChange={(event) => setFilters((current) => ({ ...current, clientId: event.target.value }))} value={filters.clientId}><option>All clients</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.companyName || client.contactName}</option>)}</select></label>
        <label htmlFor="invoice-filter-project"><span className="visually-hidden">Filter by project</span><select id="invoice-filter-project" onChange={(event) => setFilters((current) => ({ ...current, projectId: event.target.value }))} value={filters.projectId}><option>All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label htmlFor="invoice-issue-from"><span className="visually-hidden">Issue date from</span><input id="invoice-issue-from" aria-label="Issue date from" onChange={(event) => setFilters((current) => ({ ...current, issueFrom: event.target.value }))} type="date" value={filters.issueFrom} /></label>
        <label htmlFor="invoice-issue-to"><span className="visually-hidden">Issue date to</span><input id="invoice-issue-to" aria-label="Issue date to" onChange={(event) => setFilters((current) => ({ ...current, issueTo: event.target.value }))} type="date" value={filters.issueTo} /></label>
        <label htmlFor="invoice-due-from"><span className="visually-hidden">Due date from</span><input id="invoice-due-from" aria-label="Due date from" onChange={(event) => setFilters((current) => ({ ...current, dueFrom: event.target.value }))} type="date" value={filters.dueFrom} /></label>
        <label htmlFor="invoice-due-to"><span className="visually-hidden">Due date to</span><input id="invoice-due-to" aria-label="Due date to" onChange={(event) => setFilters((current) => ({ ...current, dueTo: event.target.value }))} type="date" value={filters.dueTo} /></label>
      </div>
      {visibleRows.length ? <div className="invoice-table-wrap"><table className="invoice-table"><thead><tr><th>Invoice</th><th>Client / project</th><th>Issue date</th><th>Due date</th><th>Total</th><th>Balance</th><th>Status</th><th>Action</th></tr></thead><tbody>{visibleRows.map((invoice) => <tr key={invoice.id}>
        <td data-label="Invoice"><button className="invoice-row-link" onClick={() => openInvoiceDetails(invoice.id)}>{invoice.invoiceNumber}</button></td>
        <td data-label="Client / project"><strong>{clientName(invoice.clientId, clients)}</strong><small>{projectName(invoice.projectId, projects)}</small></td>
        <td data-label="Issue date">{formatDate(invoice.issueDate)}</td><td data-label="Due date">{formatDate(invoice.dueDate)}</td>
        <td data-label="Total">{formatMinorUnits(invoice.totalMinor, invoice.currency)}</td><td data-label="Balance">{formatMinorUnits(invoice.balanceMinor, invoice.currency)}</td>
        <td data-label="Status"><StatusBadge status={invoice.status} /></td>
        <td data-label="Action"><button className="invoice-row-link" onClick={() => openInvoiceDetails(invoice.id)}>View details</button></td>
      </tr>)}</tbody></table></div> : <div className="invoice-empty-state"><span className="invoice-empty-icon">▤</span><h2>{rows.length ? 'No invoices match these filters' : 'No invoices yet'}</h2><p>{rows.length ? 'Adjust your search or filters to see matching records.' : 'Create a draft invoice from a CRM client and optionally link it to an existing project.'}</p>{!rows.length && <button className="invoice-primary-button" onClick={() => setModal({ kind: 'editor' })}>＋ Create first invoice</button>}</div>}
    </section>
    <p className="invoice-settings-note">No business-profile Settings exist yet. Invoice currency is INR; business address and payment instructions are shown as not configured.</p>

    {modal?.kind === 'editor' && <InvoiceEditor clients={clients} invoice={modal.invoice} onCancel={() => setModal(null)} onSave={saveDraft} projects={projects} />}
    {modal?.kind === 'payment' && <InvoicePaymentForm clients={clients} invoice={modal.invoice} onCancel={() => setModal(null)} onSave={savePayment} payments={payments} projects={projects} />}
    {modal?.kind === 'issue-confirm' && <InvoiceDialog onCancel={() => setModal(null)} title={`Issue ${modal.invoice.invoiceNumber}?`}><div className="invoice-confirm-content"><p>Issuing locks this draft against routine editing and includes its amount in invoiced revenue. Confirm the client, dates, line items, and tax/discount configuration before proceeding.</p><div className="invoice-form-actions"><button className="invoice-secondary-button" onClick={() => setModal(null)}>Keep as draft</button><button className="invoice-primary-button" onClick={confirmIssue}>Confirm issue</button></div></div></InvoiceDialog>}
    {modal?.kind === 'void-confirm' && <InvoiceDialog onCancel={() => setModal(null)} title={`Void ${modal.invoice.invoiceNumber}?`}><div className="invoice-confirm-content"><p>Voiding excludes this invoice from revenue and receivables. This is an auditable action and cannot be undone.</p><label className="invoice-field" htmlFor="invoice-void-reason"><span>Reason for voiding *</span><textarea id="invoice-void-reason" onChange={(event) => setVoidReason(event.target.value)} rows={3} value={voidReason} /></label><div className="invoice-form-actions"><button className="invoice-secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="invoice-danger-button" onClick={confirmVoid}>Void invoice</button></div></div></InvoiceDialog>}
    {modal?.kind === 'details' && <InvoiceDocument invoice={withInvoicePaymentState(modal.invoice, payments, todayDate)} client={clients.find((client) => client.id === modal.invoice.clientId)} project={projects.find((project) => project.id === modal.invoice.projectId)} payments={payments} onClose={() => setModal(null)} onEdit={() => setModal({ kind: 'editor', invoice: modal.invoice })} onIssue={() => setModal({ kind: 'issue-confirm', invoice: modal.invoice })} onVoid={() => { setVoidReason(''); setModal({ kind: 'void-confirm', invoice: modal.invoice }) }} onPayment={() => setModal({ kind: 'payment', invoice: modal.invoice })} onOpenClient={onOpenClient} onOpenProject={onOpenProject} />}
  </div>
}
