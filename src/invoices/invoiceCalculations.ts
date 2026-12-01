import type { ClientPayment } from '../finance/financeTypes'
import type { Invoice, InvoiceCurrency, InvoicePaymentState, InvoiceWithPaymentState } from './invoiceTypes'
import { formatPaise, rupeesToPaise } from '../utils/formatting'

export const currencyFractionDigits: Record<InvoiceCurrency, number> = {
  INR: 2,
  USD: 2,
}

export function parseMinorUnits(value: string, currency: InvoiceCurrency): number | undefined {
  const fractionDigits = currencyFractionDigits[currency]
  const decimalPattern = fractionDigits === 0
    ? /^\d+$/
    : new RegExp(`^\\d+(?:\\.\\d{1,${fractionDigits}})?$`)
  if (!decimalPattern.test(value.trim())) return undefined
  const [whole = '', fraction = ''] = value.split('.')
  const minor = Number(whole) * (10 ** fractionDigits)
    + Number(fraction.padEnd(fractionDigits, '0') || 0)
  return Number.isSafeInteger(minor) ? minor : undefined
}

export function formatMinorUnits(amount: number, currency: InvoiceCurrency): string {
  if (currency === 'INR') return formatPaise(amount)
  if (currency === 'USD') return formatPaise(amount, 'USD')
  throw new RangeError(`Unsupported invoice currency: ${currency}`)
}

export function calculateInvoiceTotals(input: Pick<Invoice, 'lineItems' | 'discount' | 'taxes' | 'currency'>): {
  subtotalMinor: number
  discountMinor: number
  taxTotalMinor: number
  totalMinor: number
} {
  const subtotalMinor = input.lineItems.reduce((sum, line) => {
    const numerator = BigInt(line.quantityMilliUnits) * BigInt(line.unitPriceMinor)
    const lineMinor = Number((numerator + 500n) / 1000n)
    return sum + lineMinor
  }, 0)
  const rawDiscount = input.discount?.type === 'Percentage'
    ? Number((BigInt(subtotalMinor) * BigInt(input.discount.value) + 5000n) / 10000n)
    : input.discount?.value ?? 0
  const discountMinor = Math.min(subtotalMinor, Math.max(0, rawDiscount))
  const taxableMinor = subtotalMinor - discountMinor
  const taxTotalMinor = input.taxes.reduce((sum, tax) => (
    sum + Number((BigInt(taxableMinor) * BigInt(tax.rateBasisPoints) + 5000n) / 10000n)
  ), 0)
  return {
    subtotalMinor,
    discountMinor,
    taxTotalMinor,
    totalMinor: subtotalMinor - discountMinor + taxTotalMinor,
  }
}

function validInvoiceTransactions(payments: ClientPayment[]): ClientPayment[] {
  const receipts = new Map(payments
    .filter((payment) => payment.status === 'Recorded' && payment.transactionType === 'Receipt')
    .map((payment) => [payment.id, payment]))
  const seen = new Set<string>()
  return payments.filter((payment) => {
    if (payment.status !== 'Recorded' || seen.has(payment.id)) return false
    if (payment.transactionType === 'Refund' && (!payment.refundOfPaymentId || !receipts.has(payment.refundOfPaymentId))) return false
    seen.add(payment.id)
    return true
  })
}

export function invoicePaymentState(invoice: Invoice, payments: ClientPayment[], today: string): InvoicePaymentState {
  if (invoice.status === 'Draft') {
    return { amountPaidMinor: 0, balanceMinor: invoice.totalMinor, status: invoice.status }
  }
  const transactions = validInvoiceTransactions(payments)
  const receiptInvoiceIds = new Map(transactions
    .filter((payment) => payment.transactionType === 'Receipt')
    .map((payment) => [payment.id, payment.invoiceId]))
  const amountPaidMinor = transactions.reduce((sum, payment) => {
    if ((payment.currency ?? 'USD') !== invoice.currency) return sum
    const linkedInvoiceId = payment.transactionType === 'Refund' && payment.refundOfPaymentId
      ? receiptInvoiceIds.get(payment.refundOfPaymentId)
      : payment.invoiceId
    if (linkedInvoiceId !== invoice.id) return sum
    const amountMinor = rupeesToPaise(payment.amount)
    return sum + (payment.transactionType === 'Refund' ? -amountMinor : amountMinor)
  }, 0)
  const clampedAmountPaidMinor = Math.min(invoice.totalMinor, Math.max(0, amountPaidMinor))
  const balanceMinor = Math.max(0, invoice.totalMinor - clampedAmountPaidMinor)
  const status = invoice.status === 'Void'
    ? 'Void'
    : invoice.totalMinor === 0
      ? 'Issued'
    : balanceMinor === 0
    ? 'Paid'
    : clampedAmountPaidMinor > 0
      ? 'Partially Paid'
      : invoice.dueDate < today
        ? 'Overdue'
        : 'Issued'
  return { amountPaidMinor: clampedAmountPaidMinor, balanceMinor, status }
}

export function withInvoicePaymentState(invoice: Invoice, payments: ClientPayment[], today: string): InvoiceWithPaymentState {
  return { ...invoice, ...invoicePaymentState(invoice, payments, today) }
}

export function invoiceReceivableMinor(invoices: Invoice[], payments: ClientPayment[], today: string, currency: InvoiceCurrency = 'INR'): number {
  return invoices.reduce((sum, invoice) => {
    if (invoice.currency !== currency) return sum
    const state = invoicePaymentState(invoice, payments, today)
    return state.status === 'Draft' || state.status === 'Void' ? sum : sum + state.balanceMinor
  }, 0)
}

export function issuedInvoiceTotalMinor(invoices: Invoice[], currency: InvoiceCurrency = 'INR'): number {
  return invoices
    .filter((invoice) => invoice.status === 'Issued' && invoice.currency === currency)
    .reduce((sum, invoice) => sum + invoice.totalMinor, 0)
}
