import { Router } from 'express'
import { getWorkspaceId } from '../config/database.js'
import { modelForResource } from '../models/WorkspaceRecord.js'

const router = Router()

router.get('/summary', async (_request, response) => {
  const resources = ['projects', 'tasks', 'payments', 'expenses', 'invoices']
  const records = (await Promise.all(resources.map((resource) => modelForResource(resource)
    .find({ workspaceId: getWorkspaceId(), resource }).lean()))).flat()
  const workspaceId = getWorkspaceId()
  const activityResources = ['projects', 'tasks', 'payments', 'expenses', 'invoices', 'clients', 'calendar-events', 'team-members', 'documents']
  const [activityRecords, notificationRecords] = await Promise.all([
    Promise.all(activityResources.map((resource) => modelForResource(resource)
      .find({ workspaceId, resource }).sort({ 'data.updatedAt': -1 }).limit(3).lean())),
    modelForResource('notifications')
      .find({ workspaceId, resource: 'notifications' }).sort({ 'data.createdAt': -1 }).limit(8).lean(),
  ])
  const byResource = records.reduce((result, record) => {
    result[record.resource] ??= []
    result[record.resource].push(record)
    return result
  }, {})
  const get = (resource) => (byResource[resource] ?? []).map((record) => record.data)
  const projects = get('projects').filter((project) => !project.archivedAt)
  const tasks = get('tasks').filter((task) => !task.archivedAt)
  const payments = get('payments')
  const expenses = get('expenses').filter((expense) => !expense.archivedAt)
  const invoices = get('invoices')
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const deadlines = tasks
    .filter((task) => task.status !== 'Done' && task.status !== 'Blocked' && task.dueDate >= today)
    .map((task) => {
      const project = projectById.get(task.projectId)
      return {
        taskId: task.id,
        projectId: task.projectId,
        project: project?.name ?? 'Project',
        task: task.title,
        date: task.dueDate,
        days: daysBetween(today, task.dueDate),
        progress: project?.progress ?? 0,
      }
    })
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(0, 3)
  const monthly = getMonthlyTotals(payments, expenses)
  const activities = activityRecords.flat()
    .filter((record) => record.resource !== 'notifications' && record.data?.id)
    .map((record) => {
      const data = record.data
      const timestamp = data.updatedAt || data.createdAt
      if (!timestamp) return null
      const resourceLabels = {
        projects: 'project',
        tasks: 'task',
        payments: 'payment',
        expenses: 'expense',
        invoices: 'invoice',
        clients: 'client',
        'calendar-events': 'calendar event',
        'team-members': 'team member',
        documents: 'document',
      }
      const label = resourceLabels[record.resource]
      if (!label) return null
      const target = data.name || data.title || data.invoiceNumber || data.description || label
      return {
        id: `${record.resource}:${data.id}`,
        resource: record.resource,
        recordId: data.id,
        actor: data.updatedBy || data.recordedBy || data.assignedPartner || data.issuedBy || 'Workspace',
        action: data.createdAt === data.updatedAt ? `created a ${label}` : `updated a ${label}`,
        target,
        timestamp,
      }
    })
    .filter(Boolean)
    .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
    .slice(0, 3)
  const notifications = notificationRecords.map((record) => record.data)
    .filter((notification) => notification.id)
    .sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0))
    .slice(0, 8)
  const revenuePaise = sumByCurrency(payments, (payment) => {
    if (payment.status === 'Voided') return 0
    const amount = payment.amountPaise ?? toPaise(payment.amount ?? 0)
    return payment.transactionType === 'Refund' ? -amount : amount
  })
  const expensePaise = sumByCurrency(expenses, (expense) => expense.amountPaise ?? toPaise(expense.amount ?? 0))
  const outstandingPaise = invoices.reduce((result, invoice) => {
    if (invoice.status !== 'Issued') return result
    const currency = invoice.currency ?? 'USD'
    const invoicePaymentsPaise = payments
      .filter((payment) => payment.invoiceId === invoice.id && payment.status !== 'Voided' && (payment.currency ?? 'USD') === currency)
      .reduce((sum, payment) => {
        const amount = payment.amountPaise ?? toPaise(payment.amount ?? 0)
        return sum + (payment.transactionType === 'Refund' ? -amount : amount)
      }, 0)
    const totalPaise = invoice.totalMinor ?? toPaise(invoice.total ?? 0)
    result[currency] = (result[currency] ?? 0) + Math.max(0, totalPaise - invoicePaymentsPaise)
    return result
  }, {})

  response.json({
    projects: projects.length,
    activeProjects: projects.filter((project) => project.status !== 'Completed' && project.status !== 'On Hold').length,
    completedProjects: projects.filter((project) => project.status === 'Completed').length,
    tasks: tasks.length,
    completedTasks: tasks.filter((task) => task.status === 'Done').length,
    revenue: paiseToRupees(revenuePaise.INR ?? 0),
    expenses: paiseToRupees(expensePaise.INR ?? 0),
    profit: paiseToRupees((revenuePaise.INR ?? 0) - (expensePaise.INR ?? 0)),
    outstanding: paiseToRupees(outstandingPaise.INR ?? 0),
    legacyUsdRevenue: paiseToRupees(revenuePaise.USD ?? 0),
    legacyUsdExpenses: paiseToRupees(expensePaise.USD ?? 0),
    legacyUsdOutstanding: paiseToRupees(outstandingPaise.USD ?? 0),
    monthly,
    deadlines,
    activities,
    notifications,
  })
})

function sumByCurrency(records, getPaise) {
  return records.reduce((result, record) => {
    const currency = record.currency ?? 'USD'
    result[currency] = (result[currency] ?? 0) + getPaise(record)
    return result
  }, {})
}

function toPaise(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return 0
  const paise = Math.round(amount * 100)
  if (!Number.isSafeInteger(paise)) throw new RangeError('Financial total exceeds the safe paise range.')
  return paise
}

function paiseToRupees(paise) {
  if (!Number.isSafeInteger(paise)) throw new RangeError('Financial total exceeds the safe paise range.')
  return paise / 100
}

function getMonthlyTotals(payments, expenses) {
  const currentDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(currentDate.getFullYear(), currentDate.getMonth() - 5 + index, 1, 12)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const incomePaise = payments.reduce((total, payment) => {
      if (payment.status === 'Voided' || (payment.currency ?? 'USD') !== 'INR' || payment.paymentDate?.slice(0, 7) !== key) {
        return total
      }
      const amount = payment.amountPaise ?? toPaise(payment.amount ?? 0)
      return total + (payment.transactionType === 'Refund' ? -amount : amount)
    }, 0)
    const expensePaise = expenses.reduce((total, expense) => {
      if ((expense.currency ?? 'USD') !== 'INR' || expense.expenseDate?.slice(0, 7) !== key) return total
      return total + (expense.amountPaise ?? toPaise(expense.amount ?? 0))
    }, 0)
    return {
      month: new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(date),
      income: paiseToRupees(incomePaise),
      expenses: paiseToRupees(expensePaise),
    }
  })
}

function daysBetween(start, end) {
  const startTime = Date.parse(`${start}T00:00:00Z`)
  const endTime = Date.parse(`${end}T00:00:00Z`)
  return Math.max(0, Math.ceil((endTime - startTime) / 86400000))
}

export default router
