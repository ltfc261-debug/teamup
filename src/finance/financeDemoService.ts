import type { ProjectPartner } from '../projects/projectTypes'
import type {
  BusinessExpense,
  BusinessExpenseInput,
  ClientPayment,
  FinanceAuditEntry,
  PaymentInput,
  PaymentSchedule,
  PaymentScheduleInput,
} from './financeTypes'

const demoPayments: ClientPayment[] = []
const demoSchedules: PaymentSchedule[] = []
const demoExpenses: BusinessExpense[] = []

function cloneAudit(entries: FinanceAuditEntry[]): FinanceAuditEntry[] {
  return entries.map((entry) => ({ ...entry }))
}

function audit(action: string, details: string, recordedBy: ProjectPartner): FinanceAuditEntry {
  return {
    id: `audit-${crypto.randomUUID()}`,
    action,
    details,
    createdAt: new Date().toISOString(),
    recordedBy,
  }
}

export function listDemoPayments(): ClientPayment[] {
  return demoPayments.map((payment) => ({
    ...payment,
    ...(payment.allocation ? { allocation: { ...payment.allocation } } : {}),
    auditHistory: cloneAudit(payment.auditHistory),
  }))
}

export function createDemoPayment(input: PaymentInput): ClientPayment {
  const timestamp = new Date().toISOString()
  const payment: ClientPayment = {
    ...input,
    ...(input.allocation ? { allocation: { ...input.allocation } } : {}),
    id: `payment-${crypto.randomUUID()}`,
    status: 'Recorded',
    createdAt: timestamp,
    updatedAt: timestamp,
    auditHistory: [audit(
      input.transactionType === 'Refund' ? 'Refund recorded' : 'Receipt recorded',
      `${input.transactionType === 'Refund' ? 'Manually recorded refund' : 'Manually recorded receipt'} of ${input.amount.toFixed(2)}.`,
      input.recordedBy,
    )],
  }
  demoPayments.unshift(payment)
  return { ...payment, auditHistory: cloneAudit(payment.auditHistory) }
}

export function updateDemoPaymentMetadata(
  id: string,
  input: Pick<PaymentInput, 'method' | 'reference' | 'notes'>,
  recordedBy: ProjectPartner,
): ClientPayment | undefined {
  const payment = demoPayments.find((item) => item.id === id)
  if (!payment || payment.status === 'Voided') return undefined
  const details = `Updated method/reference/notes. Transaction amount, date, project, and allocation remain unchanged.`
  payment.method = input.method
  payment.reference = input.reference
  payment.notes = input.notes
  payment.updatedAt = new Date().toISOString()
  payment.auditHistory.unshift(audit('Metadata updated', details, recordedBy))
  return { ...payment, auditHistory: cloneAudit(payment.auditHistory) }
}

export function voidDemoPayment(id: string, reason: string, recordedBy: ProjectPartner): ClientPayment | undefined {
  const payment = demoPayments.find((item) => item.id === id)
  if (!payment || payment.status === 'Voided' || !reason.trim()) return undefined
  payment.status = 'Voided'
  payment.voidReason = reason.trim()
  payment.updatedAt = new Date().toISOString()
  payment.auditHistory.unshift(audit('Voided', reason.trim(), recordedBy))
  return { ...payment, auditHistory: cloneAudit(payment.auditHistory) }
}

export function listDemoPaymentSchedules(): PaymentSchedule[] {
  return demoSchedules.map((schedule) => ({ ...schedule, auditHistory: cloneAudit(schedule.auditHistory) }))
}

export function createDemoPaymentSchedule(input: PaymentScheduleInput): PaymentSchedule {
  const timestamp = new Date().toISOString()
  const schedule: PaymentSchedule = {
    ...input,
    id: `schedule-${crypto.randomUUID()}`,
    status: 'Scheduled',
    createdAt: timestamp,
    updatedAt: timestamp,
    auditHistory: [audit('Scheduled', `Expected amount ${input.expectedAmount.toFixed(2)} due ${input.dueDate}.`, input.recordedBy)],
  }
  demoSchedules.unshift(schedule)
  return { ...schedule, auditHistory: cloneAudit(schedule.auditHistory) }
}

export function cancelDemoPaymentSchedule(id: string, recordedBy: ProjectPartner): PaymentSchedule | undefined {
  const schedule = demoSchedules.find((item) => item.id === id)
  if (!schedule || schedule.status === 'Paid' || schedule.status === 'Cancelled') return undefined
  schedule.status = 'Cancelled'
  schedule.updatedAt = new Date().toISOString()
  schedule.auditHistory.unshift(audit('Cancelled', 'Schedule cancelled by a workspace partner.', recordedBy))
  return { ...schedule, auditHistory: cloneAudit(schedule.auditHistory) }
}

export function listDemoExpenses(): BusinessExpense[] {
  return demoExpenses.map((expense) => ({ ...expense, auditHistory: cloneAudit(expense.auditHistory) }))
}

export function createDemoExpense(input: BusinessExpenseInput): BusinessExpense {
  const timestamp = new Date().toISOString()
  const expense: BusinessExpense = {
    ...input,
    id: `expense-${crypto.randomUUID()}`,
    archivedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    auditHistory: [audit('Recorded', `Expense recorded for ${input.amount.toFixed(2)}.`, input.recordedBy)],
  }
  demoExpenses.unshift(expense)
  return { ...expense, auditHistory: cloneAudit(expense.auditHistory) }
}

export function updateDemoExpense(id: string, input: BusinessExpenseInput): BusinessExpense | undefined {
  const expense = demoExpenses.find((item) => item.id === id)
  if (!expense || expense.archivedAt) return undefined
  const previous = `${expense.amount.toFixed(2)} on ${expense.expenseDate}`
  const next = `${input.amount.toFixed(2)} on ${input.expenseDate}`
  const timestamp = new Date().toISOString()
  const updated: BusinessExpense = {
    ...expense,
    ...input,
    id,
    updatedAt: timestamp,
    auditHistory: [
      audit('Updated', `Changed from ${previous} to ${next}.`, input.recordedBy),
      ...expense.auditHistory,
    ],
  }
  demoExpenses[demoExpenses.findIndex((item) => item.id === id)] = updated
  return { ...updated, auditHistory: cloneAudit(updated.auditHistory) }
}

export function archiveDemoExpense(id: string, recordedBy: ProjectPartner): BusinessExpense | undefined {
  const expense = demoExpenses.find((item) => item.id === id)
  if (!expense || expense.archivedAt) return undefined
  const timestamp = new Date().toISOString()
  expense.archivedAt = timestamp
  expense.updatedAt = timestamp
  expense.auditHistory.unshift(audit('Archived', 'Expense archived; it is excluded from active totals.', recordedBy))
  return { ...expense, auditHistory: cloneAudit(expense.auditHistory) }
}

export function getDemoFinanceAuditHistory(): FinanceAuditEntry[] {
  return [
    ...demoPayments.flatMap((item) => item.auditHistory),
    ...demoSchedules.flatMap((item) => item.auditHistory),
    ...demoExpenses.flatMap((item) => item.auditHistory),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((item) => ({ ...item }))
}
