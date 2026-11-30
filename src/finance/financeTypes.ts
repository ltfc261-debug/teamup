import type { ProjectPartner } from '../projects/projectTypes'

export const paymentMethods = ['Bank Transfer', 'UPI', 'Cash', 'Card', 'Other'] as const
export const expenseCategories = ['Hosting', 'Domain', 'Software', 'Marketing', 'Contractor', 'Equipment', 'Travel', 'Office', 'Other'] as const
export const paymentScheduleKinds = ['Advance', 'Milestone', 'Installment', 'Final payment'] as const
export const paymentScheduleStatuses = ['Scheduled', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'] as const

export type PaymentMethod = (typeof paymentMethods)[number]
export type ExpenseCategory = (typeof expenseCategories)[number]
export type PaymentScheduleKind = (typeof paymentScheduleKinds)[number]
export type PaymentScheduleStatus = (typeof paymentScheduleStatuses)[number]
export type PaymentTransactionType = 'Receipt' | 'Refund'

export type FinanceAuditEntry = {
  id: string
  action: string
  details: string
  createdAt: string
  recordedBy: ProjectPartner
}

export type PaymentAllocation = {
  scheduleId: string
  amount: number
}

export type ClientPayment = {
  id: string
  currency?: 'INR' | 'USD'
  transactionType: PaymentTransactionType
  refundOfPaymentId?: string
  invoiceId?: string
  clientId: string
  projectId: string
  amount: number
  paymentDate: string
  method: PaymentMethod
  reference?: string
  notes?: string
  recordedBy: ProjectPartner
  allocation?: PaymentAllocation
  status: 'Recorded' | 'Voided'
  voidReason?: string
  createdAt: string
  updatedAt: string
  auditHistory: FinanceAuditEntry[]
}

export type PaymentInput = Omit<
  ClientPayment,
  'id' | 'status' | 'voidReason' | 'createdAt' | 'updatedAt' | 'auditHistory'
>

export type PaymentSchedule = {
  id: string
  currency?: 'INR' | 'USD'
  clientId: string
  projectId: string
  recordedBy: ProjectPartner
  kind: PaymentScheduleKind
  expectedAmount: number
  dueDate: string
  notes?: string
  status: PaymentScheduleStatus
  createdAt: string
  updatedAt: string
  auditHistory: FinanceAuditEntry[]
}

export type PaymentScheduleInput = Omit<
  PaymentSchedule,
  'id' | 'status' | 'createdAt' | 'updatedAt' | 'auditHistory'
>

export type BusinessExpense = {
  id: string
  currency?: 'INR' | 'USD'
  title: string
  description: string
  category: ExpenseCategory
  amount: number
  expenseDate: string
  method: PaymentMethod
  vendor?: string
  receiptReference?: string
  projectId?: string
  recordedBy: ProjectPartner
  notes?: string
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  auditHistory: FinanceAuditEntry[]
}

export type BusinessExpenseInput = Omit<
  BusinessExpense,
  'id' | 'archivedAt' | 'createdAt' | 'updatedAt' | 'auditHistory'
>

export type FinanceDateRange = {
  startDate: string
  endDate: string
}

export type ProjectFinanceSummary = {
  projectId: string
  currency: 'INR' | 'USD'
  contractedValue: number
  invoicedAmount: number
  cashReceived: number
  unreceivedContractBalance: number
  outstandingReceivable: number
  expenses: number
  netCashContribution: number
}
