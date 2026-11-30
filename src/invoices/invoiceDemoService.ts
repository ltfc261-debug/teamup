import { addDemoClientInvoiceLink, removeDemoClientInvoiceLink } from '../clients/clientDemoService'
import type { ProjectPartner } from '../projects/projectTypes'
import type { Invoice, InvoiceAuditEntry, InvoiceInput, InvoiceStoredStatus } from './invoiceTypes'

const demoInvoices: Invoice[] = []

function cloneInvoice(invoice: Invoice): Invoice {
  return {
    ...invoice,
    lineItems: invoice.lineItems.map((item) => ({ ...item })),
    taxes: invoice.taxes.map((tax) => ({ ...tax })),
    ...(invoice.discount ? { discount: { ...invoice.discount } } : {}),
    auditHistory: invoice.auditHistory.map((entry) => ({ ...entry })),
  }
}

function audit(action: string, details: string, recordedBy: ProjectPartner): InvoiceAuditEntry {
  return {
    id: `invoice-audit-${crypto.randomUUID()}`,
    action,
    details,
    createdAt: new Date().toISOString(),
    recordedBy,
  }
}

function nextInvoiceNumber(issueDate: string): string {
  const year = issueDate.slice(0, 4)
  const prefix = `INV-${year}-`
  const nextNumber = demoInvoices.reduce((highest, invoice) => {
    if (!invoice.invoiceNumber.startsWith(prefix)) return highest
    const suffix = Number(invoice.invoiceNumber.slice(prefix.length))
    return Number.isSafeInteger(suffix) ? Math.max(highest, suffix) : highest
  }, 0) + 1
  let number = `${prefix}${String(nextNumber).padStart(4, '0')}`
  let collision = nextNumber
  while (demoInvoices.some((invoice) => invoice.invoiceNumber === number)) {
    collision += 1
    number = `${prefix}${String(collision).padStart(4, '0')}`
  }
  return number
}

function linkInvoiceToClient(clientId: string, invoiceId: string): void {
  addDemoClientInvoiceLink(clientId, invoiceId)
}

export function listDemoInvoices(): Invoice[] {
  return demoInvoices.map(cloneInvoice)
}

export function createDemoInvoice(input: InvoiceInput): Invoice {
  const timestamp = new Date().toISOString()
  const invoiceNumber = nextInvoiceNumber(input.issueDate)
  const invoice: Invoice = {
    ...input,
    invoiceNumber,
    id: `invoice-${crypto.randomUUID()}`,
    status: 'Draft',
    createdAt: timestamp,
    updatedAt: timestamp,
    auditHistory: [audit('Draft created', `Created ${invoiceNumber}.`, input.issuedBy)],
  }
  demoInvoices.unshift(invoice)
  linkInvoiceToClient(invoice.clientId, invoice.id)
  return cloneInvoice(invoice)
}

export function updateDemoInvoiceDraft(id: string, input: InvoiceInput): Invoice | undefined {
  const index = demoInvoices.findIndex((invoice) => invoice.id === id)
  const existing = demoInvoices[index]
  if (!existing || existing.status !== 'Draft') return undefined
  const previousClientId = existing.clientId
  const timestamp = new Date().toISOString()
  const updated: Invoice = {
    ...existing,
    ...input,
    id: existing.id,
    invoiceNumber: existing.invoiceNumber,
    status: 'Draft',
    createdAt: existing.createdAt,
    updatedAt: timestamp,
    auditHistory: [
      audit('Draft updated', 'Updated the editable draft details and calculated totals.', input.issuedBy),
      ...existing.auditHistory,
    ],
  }
  demoInvoices[index] = updated
  if (previousClientId !== updated.clientId) {
    removeDemoClientInvoiceLink(previousClientId, updated.id)
    linkInvoiceToClient(updated.clientId, updated.id)
  }
  return cloneInvoice(updated)
}

export function changeDemoInvoiceStatus(
  id: string,
  status: Extract<InvoiceStoredStatus, 'Issued' | 'Void'>,
  recordedBy: ProjectPartner,
  reason = '',
): Invoice | undefined {
  const invoice = demoInvoices.find((item) => item.id === id)
  if (!invoice || invoice.status === 'Void' || invoice.status === status) return undefined
  if (status === 'Issued' && invoice.status !== 'Draft') return undefined
  if (status === 'Void' && !reason.trim()) return undefined
  invoice.status = status
  invoice.updatedAt = new Date().toISOString()
  invoice.auditHistory.unshift(audit(
    status === 'Issued' ? 'Issued' : 'Voided',
    status === 'Issued' ? 'Invoice issued.' : reason.trim(),
    recordedBy,
  ))
  return cloneInvoice(invoice)
}
