import type { BusinessExpense, ClientPayment, PaymentSchedule, ProjectFinanceSummary } from './financeTypes'
import type { Project } from '../projects/projectTypes'
import type { Invoice } from '../invoices/invoiceTypes'
import { invoiceReceivableMinor, issuedInvoiceTotalMinor } from '../invoices/invoiceCalculations'
import { paiseToRupees, rupeesToPaise } from '../utils/formatting'

function between(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate
}

function localToday(): string {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function roundMoney(amount: number): number {
  return paiseToRupees(rupeesToPaise(amount))
}

export function totalContractedValue(projects: Project[], currency: 'INR' | 'USD' = 'INR'): number {
  return paiseToRupees(projects
    .filter((project) => (project.currency ?? 'USD') === currency)
    .reduce((sum, project) => sum + rupeesToPaise(project.budget), 0))
}

export function totalInvoicedAmount(
  invoices: Invoice[] = [],
  projectId?: string,
  currency: 'INR' | 'USD' = 'INR',
): number {
  const scopedInvoices = invoices.filter((invoice) => (
    (!projectId || invoice.projectId === projectId) && invoice.currency === currency
  ))
  return roundMoney(issuedInvoiceTotalMinor(scopedInvoices, currency) / 100)
}

export function validPayments(payments: ClientPayment[]): ClientPayment[] {
  const seen = new Set<string>()
  const receipts = new Map(payments
    .filter((payment) => payment.transactionType === 'Receipt' && payment.status === 'Recorded')
    .map((payment) => [payment.id, payment]))
  return payments.filter((payment) => {
    if (payment.status !== 'Recorded' || seen.has(payment.id)) return false
    if (payment.transactionType === 'Refund' && (!payment.refundOfPaymentId || !receipts.has(payment.refundOfPaymentId))) return false
    seen.add(payment.id)
    return true
  })
}

export function availableRefundAmount(receipt: ClientPayment, payments: ClientPayment[]): number {
  if (receipt.transactionType !== 'Receipt' || receipt.status !== 'Recorded') return 0
  const refunded = validPayments(payments)
    .filter((payment) => payment.transactionType === 'Refund'
      && payment.refundOfPaymentId === receipt.id
      && (payment.currency ?? 'USD') === (receipt.currency ?? 'USD'))
    .reduce((sum, payment) => sum + rupeesToPaise(payment.amount), 0)
  return paiseToRupees(Math.max(0, rupeesToPaise(receipt.amount) - refunded))
}

export function cashReceived(
  payments: ClientPayment[],
  range?: { startDate: string; endDate: string },
  currency: 'INR' | 'USD' = 'INR',
): number {
  return roundMoney(validPayments(payments)
    .filter((payment) => (payment.currency ?? 'USD') === currency)
    .filter((payment) => !range || between(payment.paymentDate, range.startDate, range.endDate))
    .reduce((sum, payment) => sum + (payment.transactionType === 'Refund' ? -rupeesToPaise(payment.amount) : rupeesToPaise(payment.amount)), 0) / 100)
}

export function outstandingInvoiceReceivables(
  invoices: Invoice[] = [],
  payments: ClientPayment[] = [],
  today = localToday(),
  projectId?: string,
  currency: 'INR' | 'USD' = 'INR',
): number {
  const scopedInvoices = invoices.filter((invoice) => (
    (!projectId || invoice.projectId === projectId) && invoice.currency === currency
  ))
  return roundMoney(invoiceReceivableMinor(scopedInvoices, payments, today, currency) / 100)
}

export function recordedExpenses(
  expenses: BusinessExpense[],
  range?: { startDate: string; endDate: string },
  projectId?: string,
  currency: 'INR' | 'USD' = 'INR',
): number {
  const seen = new Set<string>()
  return roundMoney(expenses.reduce((sum, expense) => {
    if (expense.archivedAt || seen.has(expense.id) || !between(expense.expenseDate, range?.startDate ?? '0000-01-01', range?.endDate ?? '9999-12-31')) return sum
    if ((expense.currency ?? 'USD') !== currency) return sum
    if (projectId && expense.projectId !== projectId) return sum
    seen.add(expense.id)
    return     sum + rupeesToPaise(expense.amount)
  }, 0) / 100)
}

export function netCashFlow(
  payments: ClientPayment[],
  expenses: BusinessExpense[],
  range: { startDate: string; endDate: string },
): number {
  return roundMoney(cashReceived(payments, range) - recordedExpenses(expenses, range))
}

export function schedulePaidAmount(scheduleId: string, payments: ClientPayment[], currency: 'INR' | 'USD' = 'INR'): number {
  const transactions = validPayments(payments)
  const refundsByReceipt = new Map<string, number>()
  transactions.forEach((payment) => {
    if (payment.transactionType !== 'Refund' || !payment.refundOfPaymentId) return
    refundsByReceipt.set(
      payment.refundOfPaymentId,
      (refundsByReceipt.get(payment.refundOfPaymentId) ?? 0) + rupeesToPaise(payment.amount),
    )
  })
  return roundMoney(transactions.reduce((sum, payment) => {
    if (payment.transactionType !== 'Receipt'
      || payment.allocation?.scheduleId !== scheduleId
      || (payment.currency ?? 'USD') !== currency) return sum
    const refunded = Math.min(payment.allocation.amount, refundsByReceipt.get(payment.id) ?? 0)
    return sum + rupeesToPaise(payment.allocation.amount) - refunded
  }, 0) / 100)
}

export function scheduleBalance(schedule: PaymentSchedule, payments: ClientPayment[]): number {
  return paiseToRupees(Math.max(0, rupeesToPaise(schedule.expectedAmount) - rupeesToPaise(schedulePaidAmount(schedule.id, payments, schedule.currency ?? 'USD'))))
}

export function scheduleStatus(
  schedule: PaymentSchedule,
  payments: ClientPayment[],
  today: string,
): PaymentSchedule['status'] {
  if (schedule.status === 'Cancelled') return 'Cancelled'
  const paid = schedulePaidAmount(schedule.id, payments, schedule.currency ?? 'USD')
  if (paid >= schedule.expectedAmount) return 'Paid'
  if (paid > 0) return 'Partially Paid'
  if (schedule.dueDate < today) return 'Overdue'
  return 'Scheduled'
}

export function availableScheduleBalance(
  scheduleId: string,
  payments: ClientPayment[],
  schedules: PaymentSchedule[],
): number {
  const schedule = schedules.find((item) => item.id === scheduleId)
  return schedule ? scheduleBalance(schedule, payments) : 0
}

export function projectFinanceSummaries(
  projects: Project[],
  payments: ClientPayment[],
  expenses: BusinessExpense[],
  invoices: Invoice[] = [],
  today = localToday(),
): ProjectFinanceSummary[] {
  const uniqueProjects = [...new Map(projects.map((project) => [project.id, project])).values()]
  const uniquePayments = validPayments(payments)
  return uniqueProjects.map((project) => {
    const currency = project.currency ?? 'USD'
    const received = cashReceived(uniquePayments.filter((payment) => payment.projectId === project.id), undefined, currency)
    const projectExpenses = recordedExpenses(expenses, undefined, project.id, currency)
    return {
      projectId: project.id,
      currency,
      contractedValue: paiseToRupees(rupeesToPaise(project.budget)),
      invoicedAmount: totalInvoicedAmount(invoices, project.id, currency),
      cashReceived: received,
      unreceivedContractBalance: paiseToRupees(Math.max(0, rupeesToPaise(project.budget) - rupeesToPaise(received))),
      outstandingReceivable: outstandingInvoiceReceivables(invoices, payments, today, project.id, currency),
      expenses: projectExpenses,
      netCashContribution: roundMoney(received - projectExpenses),
    }
  })
}

export function monthlyTotals(
  payments: ClientPayment[],
  expenses: BusinessExpense[],
  months = 6,
  now = new Date(),
): { month: string; income: number; expenses: number }[] {
  const indiaNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  return Array.from({ length: months }, (_, index) => {
    const date = new Date(indiaNow.getFullYear(), indiaNow.getMonth() - months + index + 1, 1, 12)
    const startDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
    const endDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()).padStart(2, '0')}`
    return {
      month: new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(date),
      income: cashReceived(payments, { startDate, endDate }, 'INR'),
      expenses: recordedExpenses(expenses, { startDate, endDate }, undefined, 'INR'),
    }
  })
}

export function totalAllocated(payment: ClientPayment): number {
  return payment.allocation ? roundMoney(payment.allocation.amount) : 0
}
