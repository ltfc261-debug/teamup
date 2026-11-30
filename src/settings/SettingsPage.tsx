import { useEffect, useState } from 'react'
import { createRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import './settings.css'

type Settings = {
  displayName: string
  email: string
  workspaceName: string
  timezone: string
  currency: 'INR'
  notifications: boolean
  deadlineReminders: boolean
  paymentReminders: boolean
}

const defaults: Settings = {
  displayName: 'Jordan Miller',
  email: 'jordan@teamup.example',
  workspaceName: 'Team UP Studio',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  notifications: true,
  deadlineReminders: true,
  paymentReminders: false,
}

export default function SettingsPage({ theme, onThemeChange }: { theme: 'light' | 'dark'; onThemeChange: (theme: 'light' | 'dark') => void }) {
  const [settings, setSettings] = useState<Settings>(defaults)
  const [recordId, setRecordId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listRecords<Settings & { id: string }>('settings')
      .then((records) => {
        if (active && records[0]) {
          setSettings({ ...defaults, ...records[0], timezone: 'Asia/Kolkata', currency: 'INR' })
          setRecordId(records[0].id)
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load settings.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useWorkspaceDataRefresh(async () => {
    const records = await listRecords<Settings & { id: string }>('settings')
    if (records[0]) {
      setSettings({ ...defaults, ...records[0], timezone: 'Asia/Kolkata', currency: 'INR' })
      setRecordId(records[0].id)
    } else {
      setSettings(defaults)
      setRecordId('')
    }
  }, (cause) => setError(cause instanceof Error ? cause.message : 'Could not refresh settings.'))

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((current) => ({ ...current, [key]: value }))

  const save = async () => {
    setError('')
    setSaved(false)
    if (!settings.displayName.trim() || !settings.workspaceName.trim()) {
      setError('Display name and workspace name are required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email)) {
      setError('Enter a valid email address.')
      return
    }
    try {
      if (recordId) {
        await updateRecord('settings', recordId, settings)
      } else {
        const record = await createRecord<Settings & { id: string }>('settings', settings)
        setRecordId(record.id)
      }
      setSaved(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save settings.')
    }
  }

  return (
    <div className="page-content settings-page">
      <div className="projects-demo-note"><span className="demo-indicator" /> Workspace preferences are stored in MongoDB.</div>
      <header className="settings-header"><div><p className="eyebrow">WORKSPACE CONFIGURATION</p><h1>Settings</h1><p>Manage profile, workspace, preferences and security.</p></div><button className="project-primary-button" onClick={save}>Save changes</button></header>
      {loading && <p role="status">Loading settings…</p>}
      {error && <div className="settings-notice" role="alert">{error}</div>}
      {saved && <div className="settings-notice" role="status">Settings saved.<button aria-label="Dismiss" onClick={() => setSaved(false)}>×</button></div>}
      <section className="settings-grid">
        <article className="panel settings-card"><h2>Profile</h2><p>Personal details visible within the workspace.</p><label><span>Display name</span><input value={settings.displayName} onChange={(event) => update('displayName', event.target.value)} /></label><label><span>Email address</span><input type="email" value={settings.email} onChange={(event) => update('email', event.target.value)} /></label></article>
        <article className="panel settings-card"><h2>Workspace</h2><p>Name and regional defaults.</p><label><span>Workspace name</span><input value={settings.workspaceName} onChange={(event) => update('workspaceName', event.target.value)} /></label><label><span>Timezone</span><select value={settings.timezone} onChange={(event) => update('timezone', event.target.value)}><option value="Asia/Kolkata">India Standard Time</option></select></label></article>
        <article className="panel settings-card"><h2>Appearance</h2><p>Choose the interface theme.</p><div className="settings-theme"><button className={theme === 'light' ? 'selected' : ''} onClick={() => onThemeChange('light')}>☼<span>Light</span></button><button className={theme === 'dark' ? 'selected' : ''} onClick={() => onThemeChange('dark')}>☾<span>Dark</span></button></div></article>
        <article className="panel settings-card"><h2>Notifications</h2><p>Configure demo notification preferences.</p><Toggle label="Workspace notifications" checked={settings.notifications} onChange={(value) => update('notifications', value)} /><Toggle label="Deadline reminders" checked={settings.deadlineReminders} onChange={(value) => update('deadlineReminders', value)} /><Toggle label="Payment reminders" checked={settings.paymentReminders} onChange={(value) => update('paymentReminders', value)} /></article>
        <article className="panel settings-card"><h2>Currency</h2><p>Currency format for financial modules.</p><label><span>Display currency</span><select value={settings.currency} disabled><option value="INR">INR — Indian Rupee</option></select></label><small>Workspace currency is INR (₹).</small></article>
        <article className="panel settings-card"><h2>Security</h2><p>Protect workspace access.</p><button className="settings-action" type="button">Change password</button><button className="settings-action" type="button">Manage sessions</button><small>Backend authentication is not connected in this demo.</small></article>
      </section>
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="settings-toggle"><span>{label}</span><button type="button" role="switch" aria-checked={checked} className={checked ? 'on' : ''} onClick={() => onChange(!checked)}><i /></button></label>
}
