import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import ProjectsPage from './projects/ProjectsPage'
import TasksPage from './tasks/TasksPage'
import CalendarPage from './calendar/CalendarPage'
import ClientsPage from './clients/ClientsPage'
import FinancePage from './finance/FinancePage'
import InvoicesPage from './invoices/InvoicesPage'
import ReportsPage from './reports/ReportsPage'
import TeamPage from './team/TeamPage'
import DocumentsPage from './documents/DocumentsPage'
import SettingsPage from './settings/SettingsPage'
import {
  ApiError,
  clearApiAuthContext,
  getAuthSession,
  getDashboardSummary,
  setApiAuthContext,
  signIn,
  signOut,
  updateRecord,
  type AuthSession,
  type DashboardNotification,
  type DashboardSummary,
  type WorkspaceAccess,
} from './api'
import { formatCurrency, formatDate as formatAppDate } from './utils/formatting'
import LoginPage from './auth/LoginPage'
import './App.css'

type IconName =
  | 'overview'
  | 'projects'
  | 'tasks'
  | 'calendar'
  | 'clients'
  | 'finance'
  | 'invoices'
  | 'reports'
  | 'team'
  | 'documents'
  | 'settings'
  | 'search'
  | 'bell'
  | 'chevron'
  | 'collapse'
  | 'menu'
  | 'arrowUp'
  | 'arrowDown'
  | 'clock'
  | 'check'
  | 'external'

type NavigationItem = {
  label: string
  icon: IconName
}

const navigationGroups: { label: string; items: NavigationItem[] }[] = [
  {
    label: 'WORKSPACE',
    items: [
      { label: 'Overview', icon: 'overview' },
      { label: 'Projects', icon: 'projects' },
      { label: 'Tasks', icon: 'tasks' },
      { label: 'Calendar', icon: 'calendar' },
      { label: 'Clients', icon: 'clients' },
    ],
  },
  {
    label: 'BUSINESS',
    items: [
      { label: 'Finance', icon: 'finance' },
      { label: 'Invoices', icon: 'invoices' },
      { label: 'Reports', icon: 'reports' },
    ],
  },
  {
    label: 'MANAGE',
    items: [
      { label: 'Team', icon: 'team' },
      { label: 'Documents', icon: 'documents' },
      { label: 'Settings', icon: 'settings' },
    ],
  },
]

function isNotificationRead(notification: DashboardNotification) {
  return Boolean(notification.readAt || notification.isRead || notification.read)
}

function lineChartPath(values: number[], minValue: number, maxValue: number) {
  if (!values.length) return ''
  const width = 600
  const top = 18
  const bottom = 175
  const denominator = Math.max(1, values.length - 1)
  return values.map((value, index) => {
    const x = index * width / denominator
    const y = bottom - (value - minValue) / (maxValue - minValue) * (bottom - top)
    return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
  }).join(' ')
}

function timeAgo(timestamp: string) {
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 60000))
  if (!Number.isFinite(elapsedMinutes)) return 'Recently'
  if (elapsedMinutes < 1) return 'Just now'
  if (elapsedMinutes < 60) return `${elapsedMinutes} min ago`
  const elapsedHours = Math.floor(elapsedMinutes / 60)
  if (elapsedHours < 24) return `${elapsedHours} hr ago`
  const elapsedDays = Math.floor(elapsedHours / 24)
  return `${elapsedDays} day${elapsedDays === 1 ? '' : 's'} ago`
}

function activityInitials(actor: string) {
  const parts = actor.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'TU'
}

function userInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'TU'
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || 'there'
}

const iconPaths: Record<IconName, ReactNode> = {
  overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="4" rx="1.5" /><rect x="13.5" y="10.5" width="7" height="10" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  projects: <><path d="M3 7.5h7l2 2h9v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M3 7.5v-2a2 2 0 0 1 2-2h4l2 2h5" /></>,
  tasks: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="m8 12 2.5 2.5L16.5 9" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" /><path d="M8 13h2M14 13h2M8 17h2" /></>,
  clients: <><circle cx="9" cy="8" r="3" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 15a4.5 4.5 0 0 1 3.5 4.4" /></>,
  finance: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9h17M7 15h3M16 14v4M14 16h4M7 3v2" /></>,
  invoices: <><path d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z" /><path d="M14 3.5v5h5M8 13h8M8 17h6" /></>,
  reports: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  team: <><circle cx="9" cy="8" r="3" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 11a3 3 0 1 0 0-6M17 15a4.5 4.5 0 0 1 3.5 4.4" /></>,
  documents: <><path d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z" /><path d="M14 3.5v5h5M8 13h8M8 17h6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a7.7 7.7 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a7.7 7.7 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7.2 7.2 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a7.7 7.7 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a7.7 7.7 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7.2 7.2 0 0 1 0 1.8Z" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  collapse: <><path d="M4 5h16M4 12h16M4 19h16" /><path d="m9 8-3 4 3 4" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  arrowUp: <><path d="m7 14 5-5 5 5" /><path d="M12 9v11" /></>,
  arrowDown: <><path d="m7 10 5 5 5-5" /><path d="M12 15V4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" /></>,
}

function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  )
}

function App() {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [workspaceId, setWorkspaceId] = useState('')
  const [authStatus, setAuthStatus] = useState<'loading' | 'signed-in' | 'signed-out'>('loading')
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true
    const expireSession = () => {
      clearApiAuthContext()
      setSession(null)
      setWorkspaceId('')
      setAuthError('Your session expired. Sign in again.')
      setAuthStatus('signed-out')
    }

    window.addEventListener('teamup:session-expired', expireSession)
    getAuthSession()
      .then((currentSession) => {
        if (!active) return
        const workspace = currentSession.workspaces[0]
        if (!workspace) {
          setAuthError('This account has no workspace access. Contact your workspace administrator.')
          setAuthStatus('signed-out')
          return
        }
        setApiAuthContext({ workspaceId: workspace.id, csrfToken: currentSession.csrfToken })
        setSession(currentSession)
        setWorkspaceId(workspace.id)
        setAuthStatus('signed-in')
      })
      .catch((cause: unknown) => {
        if (!active) return
        clearApiAuthContext()
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setAuthError(cause instanceof Error ? cause.message : 'Could not verify your session.')
        }
        setAuthStatus('signed-out')
      })

    return () => {
      active = false
      window.removeEventListener('teamup:session-expired', expireSession)
    }
  }, [])

  const handleLogin = async (email: string, password: string) => {
    const nextSession = await signIn(email, password)
    const workspace = nextSession.workspaces[0]
    if (!workspace) throw new Error('This account has no workspace access. Contact your workspace administrator.')
    setApiAuthContext({ workspaceId: workspace.id, csrfToken: nextSession.csrfToken })
    setSession(nextSession)
    setWorkspaceId(workspace.id)
    setAuthError('')
    setAuthStatus('signed-in')
  }

  const handleLogout = async () => {
    try {
      await signOut()
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401)) {
        throw cause
      }
    }
    clearApiAuthContext()
    setSession(null)
    setWorkspaceId('')
    setAuthError('')
    setAuthStatus('signed-out')
  }

  const changeWorkspace = (nextWorkspaceId: string) => {
    const workspace = session?.workspaces.find((candidate) => candidate.id === nextWorkspaceId)
    if (!session || !workspace) return
    setApiAuthContext({ workspaceId: workspace.id, csrfToken: session.csrfToken })
    setWorkspaceId(workspace.id)
  }

  if (authStatus === 'loading') {
    return <main aria-live="polite" className="auth-page"><p role="status">Checking your Team UP session…</p></main>
  }
  if (authStatus !== 'signed-in' || !session) {
    return <LoginPage initialError={authError} onLogin={handleLogin} />
  }

  const activeWorkspace = session.workspaces.find((workspace) => workspace.id === workspaceId)
  if (!activeWorkspace) {
    return <LoginPage initialError="This account has no workspace access. Contact your workspace administrator." onLogin={handleLogin} />
  }

  return (
    <DashboardApp
      activeWorkspace={activeWorkspace}
      key={workspaceId}
      onLogout={handleLogout}
      onWorkspaceChange={changeWorkspace}
      session={session}
    />
  )
}

function DashboardApp({
  session,
  activeWorkspace,
  onWorkspaceChange,
  onLogout,
}: {
  session: AuthSession
  activeWorkspace: WorkspaceAccess
  onWorkspaceChange: (workspaceId: string) => void
  onLogout: () => Promise<void>
}) {
  const [activePage, setActivePage] = useState('Overview')
  const [projectToOpenFromTask, setProjectToOpenFromTask] = useState<string | null>(null)
  const [taskToOpenFromCalendar, setTaskToOpenFromCalendar] = useState<string | null>(null)
  const [clientToOpenFromCalendar, setClientToOpenFromCalendar] = useState<string | null>(null)
  const [invoiceToOpen, setInvoiceToOpen] = useState<string | null>(null)
  const [initialCreateProject, setInitialCreateProject] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false)
  const [isNotificationOpen, setIsNotificationOpen] = useState(false)
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [dashboard, setDashboard] = useState<DashboardSummary>({
    projects: 0,
    activeProjects: 0,
    completedProjects: 0,
    tasks: 0,
    completedTasks: 0,
    revenue: 0,
    expenses: 0,
    profit: 0,
    outstanding: 0,
    monthly: [],
    deadlines: [],
    activities: [],
    notifications: [],
  })
  const [dashboardError, setDashboardError] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const savedTheme = window.localStorage.getItem('teamup-theme')
    return savedTheme === 'dark' ? 'dark' : 'light'
  })

  useEffect(() => {
    let active = true
    const refresh = () => {
      getDashboardSummary()
        .then((summary) => {
          if (active) {
            setDashboard(summary)
            setDashboardError('')
          }
        })
        .catch((error: unknown) => {
          if (active) setDashboardError(error instanceof Error ? error.message : 'Dashboard data is unavailable.')
        })
    }
    refresh()
    const interval = window.setInterval(refresh, 15000)
    window.addEventListener('teamup:data-changed', refresh)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('teamup:data-changed', refresh)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('teamup-theme', theme)
  }, [theme])

  useEffect(() => {
    if (isMobileSearchOpen) searchInputRef.current?.focus()
  }, [isMobileSearchOpen])

  useEffect(() => {
    const handleSearchShortcuts = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setIsMobileSearchOpen(true)
        searchInputRef.current?.focus()
      }
      if (event.key === 'Escape') {
        setSearchQuery('')
        setIsMobileSearchOpen(false)
        searchInputRef.current?.blur()
      }
    }

    window.addEventListener('keydown', handleSearchShortcuts)
    return () => window.removeEventListener('keydown', handleSearchShortcuts)
  }, [])

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredDeadlines = useMemo(
    () => dashboard.deadlines.filter((deadline) => `${deadline.project} ${deadline.task}`.toLowerCase().includes(normalizedQuery)),
    [dashboard.deadlines, normalizedQuery],
  )
  const filteredActivities = useMemo(
    () => dashboard.activities.filter((activity) => `${activity.actor} ${activity.action} ${activity.target}`.toLowerCase().includes(normalizedQuery)),
    [dashboard.activities, normalizedQuery],
  )

  const selectPage = (page: string) => {
    if (page !== 'Projects') setProjectToOpenFromTask(null)
    if (page !== 'Projects') setInitialCreateProject(false)
    if (page !== 'Tasks') setTaskToOpenFromCalendar(null)
    if (page !== 'Clients') setClientToOpenFromCalendar(null)
    if (page !== 'Invoices') setInvoiceToOpen(null)
    setActivePage(page)
    setIsMobileNavOpen(false)
  }

  const handleLogoutClick = async () => {
    setLogoutError('')
    try {
      await onLogout()
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'Could not sign out.')
    }
  }

  const openNewProject = () => {
    setProjectToOpenFromTask(null)
    setInitialCreateProject(true)
    setActivePage('Projects')
  }

  const openProjectFromTask = (projectId: string) => {
    setProjectToOpenFromTask(projectId)
    setActivePage('Projects')
    setIsMobileNavOpen(false)
  }

  const openTaskFromCalendar = (taskId: string) => {
    setTaskToOpenFromCalendar(taskId)
    setActivePage('Tasks')
    setIsMobileNavOpen(false)
  }

  const clearTaskToOpenFromCalendar = useCallback(() => setTaskToOpenFromCalendar(null), [])
  const openClientFromCalendar = (clientId: string) => {
    setClientToOpenFromCalendar(clientId)
    setActivePage('Clients')
    setIsMobileNavOpen(false)
  }
  const clearClientToOpenFromCalendar = useCallback(() => setClientToOpenFromCalendar(null), [])
  const openInvoice = (invoiceId: string) => {
    setInvoiceToOpen(invoiceId)
    setActivePage('Invoices')
    setIsMobileNavOpen(false)
  }
  const clearInvoiceToOpen = useCallback(() => setInvoiceToOpen(null), [])

  const openRecord = (resource: string, recordId: string) => {
    if (resource === 'projects' && recordId) openProjectFromTask(recordId)
    else if (resource === 'tasks' && recordId) openTaskFromCalendar(recordId)
    else if (resource === 'clients' && recordId) openClientFromCalendar(recordId)
    else if (resource === 'invoices' && recordId) openInvoice(recordId)
    else if (resource === 'payments' || resource === 'expenses' || resource === 'payment-schedules') selectPage('Finance')
    else if (resource === 'calendar-events') selectPage('Calendar')
    else if (resource === 'team-members') selectPage('Team')
    else if (resource === 'documents') selectPage('Documents')
    else if (resource === 'settings') selectPage('Settings')
  }

  const navigateToNotification = (notification: DashboardNotification) => {
    if (notification.targetPage && navigationGroups.some((group) => group.items.some((item) => item.label === notification.targetPage))) {
      selectPage(notification.targetPage)
      return
    }
    if (notification.projectId) openRecord('projects', notification.projectId)
    else if (notification.taskId) openRecord('tasks', notification.taskId)
    else if (notification.clientId) openRecord('clients', notification.clientId)
    else if (notification.invoiceId) openRecord('invoices', notification.invoiceId)
    else {
      const resource = notification.targetResource ?? notification.resource
      const recordId = notification.targetId ?? notification.recordId
      if (resource && recordId) openRecord(resource, recordId)
      else if (resource) openRecord(resource, '')
    }
  }

  const markNotificationRead = async (notification: DashboardNotification) => {
    try {
      if (!isNotificationRead(notification)) {
        await updateRecord('notifications', notification.id, {
          ...notification,
          isRead: true,
          readAt: new Date().toISOString(),
        })
      }
      setDashboard((current) => ({
        ...current,
        notifications: current.notifications.map((item) => item.id === notification.id
          ? { ...item, isRead: true, readAt: item.readAt ?? new Date().toISOString() }
          : item),
      }))
      setIsNotificationOpen(false)
      navigateToNotification(notification)
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'The notification could not be updated.')
    }
  }

  const markAllNotificationsRead = async () => {
    const unread = dashboard.notifications.filter((notification) => !isNotificationRead(notification))
    try {
      await Promise.all(unread.map((notification) => updateRecord('notifications', notification.id, {
        ...notification,
        isRead: true,
        readAt: new Date().toISOString(),
      })))
      setDashboard((current) => ({
        ...current,
        notifications: current.notifications.map((notification) => ({
          ...notification,
          isRead: true,
          readAt: notification.readAt ?? new Date().toISOString(),
        })),
      }))
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : 'Notifications could not be marked as read.')
    }
  }

  const unreadNotificationCount = dashboard.notifications.filter((notification) => !isNotificationRead(notification)).length
  const monthly = dashboard.monthly
  const monthlyProfit = monthly.map((month) => month.income - month.expenses)
  const chartMinimum = Math.min(0, ...monthlyProfit)
  const chartMaximum = Math.max(1, ...monthly.flatMap((month) => [month.income, month.expenses]))
  const incomePath = lineChartPath(monthly.map((month) => month.income), chartMinimum, chartMaximum)
  const expensePath = lineChartPath(monthly.map((month) => month.expenses), chartMinimum, chartMaximum)
  const profitPath = lineChartPath(monthlyProfit, chartMinimum, chartMaximum)
  const incomeAreaPath = incomePath ? `${incomePath} L 600 190 L 0 190 Z` : ''

  return (
    <div className={`app-shell${isCollapsed ? ' sidebar-collapsed' : ''}`}>
      {isMobileNavOpen && (
        <button
          aria-label="Dismiss navigation overlay"
          className="mobile-backdrop"
          onClick={() => setIsMobileNavOpen(false)}
        />
      )}
      <aside className={`sidebar${isMobileNavOpen ? ' sidebar-open' : ''}`} aria-label="Main navigation">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); selectPage('Overview') }}>
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <span className="brand-name">team<span>up</span></span>
          <span className="brand-beta">STUDIO</span>
        </a>

        <div className="workspace-switcher-wrap">
          <button
            aria-expanded={isWorkspaceMenuOpen}
            className="workspace-switcher"
            aria-label={`Current workspace: ${activeWorkspace.name}`}
            onClick={() => setIsWorkspaceMenuOpen(!isWorkspaceMenuOpen)}
          >
            <span className="workspace-avatar">{activeWorkspace.name.charAt(0).toUpperCase()}</span>
            <span className="workspace-copy"><strong>{activeWorkspace.name}</strong><small>{activeWorkspace.role} workspace</small></span>
            <Icon name="chevron" size={16} className="workspace-chevron" />
          </button>
          {isWorkspaceMenuOpen && (
            <div className="workspace-menu">
              {session.workspaces.map((workspace) => (
                <button
                  aria-pressed={workspace.id === activeWorkspace.id}
                  key={workspace.id}
                  onClick={() => {
                    setIsWorkspaceMenuOpen(false)
                    onWorkspaceChange(workspace.id)
                  }}
                >
                  <span className="workspace-menu-avatar">{workspace.name.charAt(0).toUpperCase()}</span>
                  <span><strong>{workspace.name}</strong><small>{workspace.role}</small></span>
                  {workspace.id === activeWorkspace.id && <span aria-label="Active workspace">✓</span>}
                </button>
              ))}
              {logoutError && <p role="alert">{logoutError}</p>}
              <button onClick={() => { setIsWorkspaceMenuOpen(false); selectPage('Team') }}>View team directory</button>
              <button onClick={() => { void handleLogoutClick() }}>Sign out</button>
            </div>
          )}
        </div>

        <nav className="nav-groups">
          {navigationGroups.map((group) => (
            <section className="nav-group" key={group.label} aria-label={group.label.toLowerCase()}>
              <p className="nav-group-label">{group.label}</p>
              {group.items.map((item) => (
                <button
                  aria-current={activePage === item.label ? 'page' : undefined}
                  className={`nav-item${activePage === item.label ? ' active' : ''}`}
                  key={item.label}
                  onClick={() => selectPage(item.label)}
                  title={isCollapsed ? item.label : undefined}
                >
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {item.label === 'Tasks' && <span className="nav-count">8</span>}
                </button>
              ))}
            </section>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-sparkle">✳</div>
            <strong>Building together</strong>
            <p>Your shared space for great work.</p>
            <button onClick={() => selectPage('Team')}>Meet your team <Icon name="chevron" size={14} /></button>
          </div>
          <button className="partner-profile" onClick={() => selectPage('Team')} aria-label={`View ${session.user.displayName} profile`}>
            <span className="avatar avatar-jordan">{userInitials(session.user.displayName)}</span>
            <span className="partner-copy"><strong>{session.user.displayName}</strong><small>{session.user.email}</small></span>
            <Icon name="chevron" size={16} className="profile-chevron" />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              aria-label={isMobileNavOpen ? 'Close navigation' : 'Open navigation'}
              className="icon-button mobile-menu-button"
              onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
            >
              <Icon name="menu" />
            </button>
            <button
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="icon-button desktop-collapse-button"
              onClick={() => setIsCollapsed(!isCollapsed)}
            >
              <Icon name="collapse" />
            </button>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={14} /><strong>{activePage}</strong></div>
          </div>
          <div className="topbar-actions">
            <label className={`search-box${isMobileSearchOpen ? ' mobile-search-open' : ''}`}>
              <Icon name="search" size={18} />
              <span className="visually-hidden">Search projects and activity</span>
              <input
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search anything..."
                ref={searchInputRef}
                value={searchQuery}
              />
              {searchQuery ? (
                <button aria-label="Clear search" className="search-clear" onClick={() => { setSearchQuery(''); setIsMobileSearchOpen(false) }} type="button">×</button>
              ) : (
                <kbd>Ctrl/⌘ K</kbd>
              )}
            </label>
            <button
              aria-label={isMobileSearchOpen ? 'Close search' : 'Open search'}
              className="icon-button mobile-search-button"
              onClick={() => setIsMobileSearchOpen(!isMobileSearchOpen)}
            >
              <Icon name="search" size={18} />
            </button>
            <span className="topbar-divider" />
            <button
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              aria-pressed={theme === 'dark'}
              className="theme-toggle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            >
              <span className="theme-toggle-thumb">{theme === 'light' ? '☼' : '☾'}</span>
            </button>
            <div className="notification-wrap">
              <button
                aria-expanded={isNotificationOpen}
                aria-label={`Notifications, ${unreadNotificationCount} unread`}
                className={`icon-button notification-button${isNotificationOpen ? ' pressed' : ''}`}
                onClick={() => setIsNotificationOpen(!isNotificationOpen)}
              >
                <Icon name="bell" size={19} />
                {unreadNotificationCount > 0 && <span className="notification-dot" />}
              </button>
              {isNotificationOpen && (
                <div className="notification-popover">
                  <div className="popover-heading"><div><strong>Notifications</strong><span>{unreadNotificationCount} unread updates</span></div><button disabled={unreadNotificationCount === 0} onClick={() => void markAllNotificationsRead()}>Mark all read</button></div>
                  {dashboard.notifications.length ? dashboard.notifications.map((notification) => (
                    <button
                      className={`notification-item${isNotificationRead(notification) ? ' read' : ''}`}
                      key={notification.id}
                      onClick={() => void markNotificationRead(notification)}
                    >
                      <span className={`notification-symbol${isNotificationRead(notification) ? ' success' : ' warning'}`}><Icon name={isNotificationRead(notification) ? 'check' : 'bell'} size={16} /></span>
                      <div><strong>{notification.title || 'Workspace update'}</strong><p>{notification.message || 'There is an update in your workspace.'}</p><small>{notification.createdAt ? timeAgo(notification.createdAt) : 'Recently'}</small></div>
                      {!isNotificationRead(notification) && <i className="notification-unread-mark" />}
                    </button>
                  )) : <p className="empty-state">No notifications yet.</p>}
                </div>
              )}
            </div>
            <button className="topbar-avatar" aria-label={`Signed in as ${session.user.displayName}`} onClick={() => selectPage('Team')}>{userInitials(session.user.displayName)}<span className="online-indicator" /></button>
          </div>
        </header>

        {activePage === 'Overview' ? (
          <div className="page-content">
            <div className="demo-banner"><span className="demo-indicator" /> MongoDB workspace <span className="demo-banner-divider">·</span> Dashboard metrics use saved database records.</div>
            {dashboardError && <p className="search-feedback" role="alert">{dashboardError}</p>}
            <section className="welcome-row">
              <div>
                <p className="eyebrow">{formatAppDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                <h1>Good morning, {firstName(session.user.displayName)} <span className="wave" aria-hidden="true">✦</span></h1>
                <p className="welcome-subtitle">Here’s what’s happening across your studio today.</p>
              </div>
              <button className="primary-button" onClick={openNewProject}><span>＋</span> New project</button>
            </section>

            {normalizedQuery && <p className="search-feedback">Showing Overview items matching <strong>“{searchQuery.trim()}”</strong>.</p>}

            <section className="metric-grid" aria-label="Business summary">
              <article className="metric-card">
                <div className="metric-top"><span className="metric-label">Total projects</span><span className="metric-icon purple"><Icon name="projects" size={18} /></span></div>
                <div className="metric-value">{dashboard.projects}</div>
                <div className="metric-foot"><span>{dashboard.activeProjects} active</span></div>
                <div className="metric-sparkline spark-purple"><svg viewBox="0 0 100 32" aria-hidden="true"><path d="M0 25 C10 24 10 18 20 20 S32 24 40 14 S54 17 61 11 S74 16 82 8 S92 10 100 3" /></svg></div>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span className="metric-label">Revenue received</span><span className="metric-icon green"><Icon name="arrowDown" size={18} /></span></div>
                <div className="metric-value">{formatCurrency(dashboard.revenue)}</div>
                <div className="metric-foot"><span>Valid receipts less refunds</span></div>
                <div className="metric-sparkline spark-green"><svg viewBox="0 0 100 32" aria-hidden="true"><path d="M0 26 C10 21 15 27 23 19 S36 23 43 15 S57 20 66 11 S78 16 86 7 S94 10 100 2" /></svg></div>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span className="metric-label">Outstanding</span><span className="metric-icon orange"><Icon name="clock" size={18} /></span></div>
                <div className="metric-value">{formatCurrency(dashboard.outstanding)}</div>
                <div className="metric-foot"><span className="metric-caption">Issued invoice balances</span></div>
                <div className="metric-sparkline spark-orange"><svg viewBox="0 0 100 32" aria-hidden="true"><path d="M0 8 C10 11 16 7 24 14 S36 10 44 18 S57 12 65 20 S78 15 87 24 S95 18 100 28" /></svg></div>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span className="metric-label">Net profit</span><span className="metric-icon blue"><Icon name="reports" size={18} /></span></div>
                <div className="metric-value">{formatCurrency(dashboard.profit)}</div>
                <div className="metric-foot"><span>Revenue less active expenses</span></div>
                <div className="metric-sparkline spark-blue"><svg viewBox="0 0 100 32" aria-hidden="true"><path d="M0 23 C12 20 12 26 22 17 S37 21 45 12 S59 19 67 11 S79 13 87 5 S96 8 100 2" /></svg></div>
              </article>
            </section>

            <section className="dashboard-grid">
              <article className="panel revenue-panel">
                <div className="panel-heading">
                  <div><h2>Financial overview</h2><p>Income, expenses &amp; profit</p></div>
                  <span className="chart-range-label">Last 6 months</span>
                </div>
                <div className="chart-legend"><span><i className="legend-dot income-dot" />Income</span><span><i className="legend-dot expense-dot" />Expenses</span><span><i className="legend-dot profit-dot" />Profit</span></div>
                <div className="chart-area" role="img" aria-label="Financial overview based on saved payments and expenses">
                  <div className="chart-y-labels">{[3, 2, 1, 0].map((step) => <span key={step}>{formatCurrency(Math.round(chartMinimum + (chartMaximum - chartMinimum) * step / 3))}</span>)}</div>
                  <div className="chart-plot">
                    <div className="chart-grid-lines"><i /><i /><i /><i /></div>
                    <svg className="line-chart" viewBox="0 0 600 190" preserveAspectRatio="none" aria-hidden="true">
                      <defs>
                        <linearGradient id="incomeFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--chart-income)" stopOpacity=".17" /><stop offset="100%" stopColor="var(--chart-income)" stopOpacity="0" /></linearGradient>
                      </defs>
                      {incomeAreaPath && <path className="chart-area-fill" d={incomeAreaPath} />}
                      {incomePath && <path className="chart-line income-line" d={incomePath} />}
                      {expensePath && <path className="chart-line expense-line" d={expensePath} />}
                      {profitPath && <path className="chart-line profit-line" d={profitPath} />}
                    </svg>
                    <div className="chart-x-labels">{monthly.map((month) => <span key={month.month}>{month.month}</span>)}</div>
                  </div>
                </div>
                <div className="chart-summary"><span><small>Revenue</small><strong>{formatCurrency(dashboard.revenue)}</strong></span><span><small>Expenses</small><strong>{formatCurrency(dashboard.expenses)}</strong></span><span><small>Net profit</small><strong>{formatCurrency(dashboard.profit)}</strong></span></div>
              </article>

              <article className="panel projects-panel">
                <div className="panel-heading"><div><h2>Project progress</h2><p>{dashboard.activeProjects} active projects</p></div><button className="icon-link" aria-label="View all projects" onClick={() => selectPage('Projects')}><Icon name="external" size={17} /></button></div>
                <div className="project-donut-wrap"><div className="project-donut" role="img" aria-label={`Project status: ${dashboard.activeProjects} active and ${dashboard.completedProjects} completed`}><div><strong>{dashboard.projects}</strong><span>Total projects</span></div></div><div className="project-legend"><span><i className="legend-dot active-dot" />Active <strong>{dashboard.activeProjects}</strong></span><span><i className="legend-dot complete-dot" />Completed <strong>{dashboard.completedProjects}</strong></span><span><i className="legend-dot planning-dot" />Other <strong>{Math.max(0, dashboard.projects - dashboard.activeProjects - dashboard.completedProjects)}</strong></span></div></div>
                <div className="project-divider" />
                <div className="task-progress"><div><span>Tasks completed</span><strong>{dashboard.completedTasks} <small>/ {dashboard.tasks}</small></strong></div><div className="progress-track"><span style={{ width: `${dashboard.tasks ? Math.round(dashboard.completedTasks / dashboard.tasks * 100) : 0}%` }} /></div><small className="task-progress-caption">{dashboard.tasks ? Math.round(dashboard.completedTasks / dashboard.tasks * 100) : 0}% of all project tasks</small></div>
              </article>
            </section>

            <section className="dashboard-grid lower-grid">
              <article className="panel deadlines-panel">
                <div className="panel-heading"><div><h2>Upcoming deadlines</h2><p>Keep the momentum going</p></div><button className="text-link" onClick={() => selectPage('Calendar')}>View calendar <Icon name="chevron" size={14} /></button></div>
                <div className="deadline-list">
                  {filteredDeadlines.length ? filteredDeadlines.map((deadline, index) => {
                    const deadlineDate = new Date(`${deadline.date}T12:00:00`)
                    const day = new Intl.DateTimeFormat('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' }).format(deadlineDate)
                    const monthName = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(deadlineDate)
                    const color = ['violet', 'mint', 'amber'][index % 3]
                    return (
                    <button className="deadline-row" key={deadline.taskId} onClick={() => openTaskFromCalendar(deadline.taskId)}>
                      <span className={`deadline-date ${color}`}><strong>{day}</strong><small>{monthName}</small></span>
                      <span className="deadline-info"><strong>{deadline.project}</strong><small>{deadline.task}</small><span className="mini-progress"><i style={{ width: `${deadline.progress}%` }} /></span></span>
                      <span className="deadline-time"><Icon name="clock" size={13} /> {deadline.days} day{deadline.days === 1 ? '' : 's'}</span>
                    </button>
                    )
                  }) : <div className="empty-state">{dashboard.deadlines.length ? 'No deadlines match this search.' : 'No upcoming task deadlines.'}</div>}
                </div>
              </article>

              <article className="panel activity-panel">
                <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your team</p></div><button className="icon-link" aria-label="View team activity" onClick={() => selectPage('Team')}><Icon name="external" size={17} /></button></div>
                <div className="activity-list">
                  {filteredActivities.length ? filteredActivities.map((activity) => (
                    <button className="activity-row" key={activity.id} onClick={() => openRecord(activity.resource, activity.recordId)}>
                      <span className="activity-avatar lavender">{activityInitials(activity.actor)}</span>
                      <div className="activity-copy"><p><strong>{activity.actor}</strong> {activity.action} <b>{activity.target}</b></p><small>{timeAgo(activity.timestamp)}</small></div>
                    </button>
                  )) : <div className="empty-state">{dashboard.activities.length ? 'No activity matches this search.' : 'No recent activity.'}</div>}
                </div>
              </article>
            </section>
            <footer className="page-footer"><span>Team UP <span className="footer-dot">·</span> Built for two, made for more.</span><span>Dashboard data is loaded from this workspace.</span></footer>
          </div>
        ) : activePage === 'Projects' ? (
          <ProjectsPage
            initialProjectId={projectToOpenFromTask}
            onInitialProjectOpened={() => setProjectToOpenFromTask(null)}
            initialCreateProject={initialCreateProject}
            onInitialCreateProjectHandled={() => setInitialCreateProject(false)}
          />
        ) : activePage === 'Tasks' ? (
          <TasksPage
            initialTaskId={taskToOpenFromCalendar}
            onInitialTaskOpened={clearTaskToOpenFromCalendar}
            onOpenProject={openProjectFromTask}
          />
        ) : activePage === 'Calendar' ? (
          <CalendarPage
            onOpenClient={openClientFromCalendar}
            onOpenProject={openProjectFromTask}
            onOpenTask={openTaskFromCalendar}
          />
        ) : activePage === 'Clients' ? (
          <ClientsPage
            initialClientId={clientToOpenFromCalendar}
            onInitialClientOpened={clearClientToOpenFromCalendar}
            onOpenProject={openProjectFromTask}
            onOpenInvoice={openInvoice}
          />
        ) : activePage === 'Finance' ? (
          <FinancePage onOpenInvoice={openInvoice} />
        ) : activePage === 'Invoices' ? (
          <InvoicesPage
            initialInvoiceId={invoiceToOpen}
            onInitialInvoiceOpened={clearInvoiceToOpen}
            onOpenClient={openClientFromCalendar}
            onOpenProject={openProjectFromTask}
          />
        ) : activePage === 'Reports' ? (
          <ReportsPage onOpenProject={openProjectFromTask} onOpenTask={openTaskFromCalendar} />
        ) : activePage === 'Team' ? (
          <TeamPage />
        ) : activePage === 'Documents' ? (
          <DocumentsPage />
        ) : activePage === 'Settings' ? (
          <SettingsPage theme={theme} onThemeChange={setTheme} />
        ) : (
          <div className="page-content module-placeholder">
            <div className="demo-banner"><span className="demo-indicator" /> Demo workspace <span className="demo-banner-divider">·</span> Sample data only</div>
            <p className="eyebrow">TEAM UP WORKSPACE</p>
            <h1>{activePage}</h1>
            <section className="panel coming-soon-panel">
              <span className="coming-soon-icon"><Icon name={navigationGroups.flatMap((group) => group.items).find((item) => item.label === activePage)?.icon ?? 'overview'} size={24} /></span>
              <h2>{activePage} is up next</h2>
              <p>The shared workspace, Overview, and Projects module are in place. The {activePage.toLowerCase()} module is not implemented yet.</p>
              <button className="secondary-button" onClick={() => selectPage('Overview')}>Back to Overview</button>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
