import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { listRecords } from '../api'
import type { Project } from '../projects/projectTypes'
import type { BusinessTask } from '../tasks/taskTypes'
import type { ClientPayment, BusinessExpense } from '../finance/financeTypes'
import { dateInAppTimeZone, formatCurrency } from '../utils/formatting'
import { cashReceived, recordedExpenses, roundMoney } from '../finance/financeCalculations'
import './reports.css'

type Props = {
  onOpenProject: (projectId: string) => void
  onOpenTask: (taskId: string) => void
}

export default function ReportsPage({ onOpenProject, onOpenTask }: Props) {
  const [range, setRange] = useState('All time')
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<BusinessTask[]>([])
  const [payments, setPayments] = useState<ClientPayment[]>([])
  const [expenses, setExpenses] = useState<BusinessExpense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const refresh = () => {
      Promise.all([
        listRecords<Project>('projects'),
        listRecords<BusinessTask>('tasks'),
        listRecords<ClientPayment>('payments'),
        listRecords<BusinessExpense>('expenses'),
      ])
        .then(([loadedProjects, loadedTasks, loadedPayments, loadedExpenses]) => {
          if (!active) return
          setProjects(loadedProjects.filter((project) => !project.archivedAt))
          setTasks(loadedTasks.filter((task) => !task.archivedAt))
          setPayments(loadedPayments)
          setExpenses(loadedExpenses)
          setError('')
        })
        .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load report data.') })
        .finally(() => { if (active) setLoading(false) })
    }
    refresh()
    window.addEventListener('teamup:data-changed', refresh)
    return () => {
      active = false
      window.removeEventListener('teamup:data-changed', refresh)
    }
  }, [])

  const dateRange = useMemo(() => {
    const endDate = dateInAppTimeZone()
    if (range === 'Last 30 days') {
      const start = new Date(`${endDate}T12:00:00+05:30`)
      start.setDate(start.getDate() - 30)
      return { startDate: dateInAppTimeZone(start), endDate }
    }
    if (range === 'This year') return { startDate: `${endDate.slice(0, 4)}-01-01`, endDate }
    return { startDate: '0000-01-01', endDate: '9999-12-31' }
  }, [range])

  const rangeProjects = projects.filter((project) => project.createdAt.slice(0, 10) >= dateRange.startDate && project.createdAt.slice(0, 10) <= dateRange.endDate)
  const rangeTasks = tasks.filter((task) => task.createdAt.slice(0, 10) >= dateRange.startDate && task.createdAt.slice(0, 10) <= dateRange.endDate)
  const revenue = cashReceived(payments, dateRange)
  const expenseTotal = recordedExpenses(expenses, dateRange)
  const legacyUsdRevenue = cashReceived(payments, dateRange, 'USD')
  const legacyUsdExpenses = recordedExpenses(expenses, dateRange, undefined, 'USD')
  const profit = roundMoney(revenue - expenseTotal)
  const completed = rangeTasks.filter((task) => task.status === 'Done').length
  const completion = rangeTasks.length ? Math.round(completed / rangeTasks.length * 100) : 0
  const contractedInr = rangeProjects
    .filter((project) => project.currency === 'INR')
    .reduce((sum, project) => sum + project.budget, 0)
  const contractedUsd = rangeProjects
    .filter((project) => project.currency !== 'INR')
    .reduce((sum, project) => sum + project.budget, 0)
  const contracted = [
    contractedInr > 0 ? formatCurrency(contractedInr, 'INR') : '',
    contractedUsd > 0 ? formatCurrency(contractedUsd, 'USD') : '',
  ].filter(Boolean).join(' · ') || formatCurrency(0)
  const avgProgress = rangeProjects.length ? Math.round(rangeProjects.reduce((sum, project) => sum + project.progress, 0) / rangeProjects.length) : 0

  return (
    <div className="page-content reports-page">
      <div className="projects-demo-note"><span className="demo-indicator" /> Reports are calculated from MongoDB project, task, receipt, and expense records.</div>
      {loading && <p role="status">Loading report data…</p>}
      {error && <p role="alert">{error}</p>}
      <header className="reports-header"><div><p className="eyebrow">BUSINESS INSIGHTS</p><h1>Reports</h1><p>Project performance, financial results and task output.</p></div><label><span>Date range</span><select value={range} onChange={(event) => setRange(event.target.value)}><option>All time</option><option>This year</option><option>Last 30 days</option></select></label></header>
      <section className="reports-metrics">
        <article className="panel"><span>Contracted value</span><strong>{contracted}</strong><small>{rangeProjects.length} active or completed projects</small></article>
        <article className="panel"><span>Revenue received</span><strong>{formatCurrency(revenue)}</strong><small>Valid receipts less refunds{legacyUsdRevenue ? ` · Legacy USD: ${formatCurrency(legacyUsdRevenue, 'USD')}` : ''}</small></article>
        <article className="panel"><span>Expenses</span><strong>{formatCurrency(expenseTotal)}</strong><small>Recorded active expenses{legacyUsdExpenses ? ` · Legacy USD: ${formatCurrency(legacyUsdExpenses, 'USD')}` : ''}</small></article>
        <article className="panel"><span>Net profit</span><strong>{formatCurrency(profit)}</strong><small>Revenue minus expenses</small></article>
      </section>
      <section className="reports-grid">
        <article className="panel reports-chart"><div className="reports-panel-heading"><div><h2>Revenue and expenses</h2><p>{range}</p></div></div><FinancialChart revenue={revenue} expenses={expenseTotal} /></article>
        <article className="panel reports-chart"><div className="reports-panel-heading"><div><h2>Project performance</h2><p>Average progress across selected projects</p></div></div><div className="reports-progress-ring" style={{ '--progress': `${avgProgress * 3.6}deg` } as CSSProperties}><div><strong>{avgProgress}%</strong><small>average</small></div></div></article>
      </section>
      <section className="reports-grid lower">
        <article className="panel reports-table"><div className="reports-panel-heading"><div><h2>Project performance</h2><p>{rangeProjects.length} projects</p></div></div>{rangeProjects.length ? rangeProjects.map((project) => <button className="report-project-row" key={project.id} onClick={() => onOpenProject(project.id)}><span><strong>{project.name}</strong><small>{project.status}</small></span><span className="report-bar"><i style={{ width: `${project.progress}%` }} /></span><b>{project.progress}%</b></button>) : <div className="reports-empty">No projects match this date range.</div>}</article>
        <article className="panel reports-table"><div className="reports-panel-heading"><div><h2>Task completion</h2><p>{completion}% complete</p></div></div><div className="task-completion-summary"><span><strong>{completed}</strong><small>completed</small></span><span><strong>{rangeTasks.length - completed}</strong><small>open</small></span></div>{rangeTasks.slice(0, 5).map((task) => <button className="report-task-row" key={task.id} onClick={() => onOpenTask(task.id)}><span><strong>{task.title}</strong><small>{task.assignee}</small></span><b className={`report-status ${task.status === 'Done' ? 'done' : ''}`}>{task.status}</b></button>)}</article>
      </section>
    </div>
  )
}

function FinancialChart({ revenue, expenses }: { revenue: number; expenses: number }) {
  const max = Math.max(revenue, expenses, 1)
  const revenueHeight = Math.round(revenue / max * 100)
  const expenseHeight = Math.round(expenses / max * 100)
  return (
    <div className="reports-bar-chart" role="img" aria-label={`Revenue ${revenue}, expenses ${expenses}`}>
      <div className="report-bar-group"><div><i style={{ height: `${revenueHeight}%` }} /></div><span>Revenue</span></div>
      <div className="report-bar-group expense"><div><i style={{ height: `${expenseHeight}%` }} /></div><span>Expenses</span></div>
    </div>
  )
}
