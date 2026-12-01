import type { ProjectPartner } from '../projects/projectTypes'

export const invoiceStatuses = ['Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Void'] as const
export const invoiceCurrencies = ['INR'] as const
export const discountTypes = ['Fixed amount', 'Percentage'] as const

export type InvoiceStatus = (typeof invoiceStatuses)[number]
export type InvoiceCurrency = (typeof invoiceCurrencies)[number] | 'USD'
export type InvoiceDiscountType = (typeof discountTypes)[number]
export type InvoiceStoredStatus = 'Draft' | 'Issued' | 'Void'

export type InvoiceLineItem = {
  id: string
  description: string
  quantityMilliUnits: number
  unitPriceMinor: number
}

export type InvoiceTaxEntry = {
  id: string
  name: string
  rateBasisPoints: number
}

export type InvoiceDiscount = {
  type: InvoiceDiscountType
  value: number
}

export type InvoiceAuditEntry = {
  id: string
  action: string
  details: string
  createdAt: string
  recordedBy: ProjectPartner
}

export type Invoice = {
  id: string
  invoiceNumber: string
  clientId: string
  projectId?: string
  issueDate: string
  dueDate: string
  lineItems: InvoiceLineItem[]
  subtotalMinor: number
  discount?: InvoiceDiscount
  discountMinor: number
  taxes: InvoiceTaxEntry[]
  taxTotalMinor: number
  totalMinor: number
  currency: InvoiceCurrency
  status: InvoiceStoredStatus
  paymentTerms: string
  notes: string
  termsOfService: string
  issuedBy: ProjectPartner
  createdAt: string
  updatedAt: string
  auditHistory: InvoiceAuditEntry[]
}

export type InvoiceInput = Omit<
  Invoice,
  'id' | 'invoiceNumber' | 'status' | 'createdAt' | 'updatedAt' | 'auditHistory'
>

export type InvoicePaymentState = {
  amountPaidMinor: number
  balanceMinor: number
  status: InvoiceStatus
}

export type InvoiceWithPaymentState = Omit<Invoice, 'status'> & InvoicePaymentState
