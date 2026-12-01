import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createRecord, deleteRecord, listRecords, updateRecord } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import type { BusinessTask } from '../tasks/taskTypes'
import { teamPermissions, teamRoles, type TeamMember, type TeamMemberInput, type TeamPermission, type TeamRole } from './teamTypes'
import './team.css'

function memberInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}

type ModalState =
  | { kind: 'form'; member?: TeamMember }
  | { kind: 'delete'; member: TeamMember }
  | null

export default function TeamPage() {
  const [members, setMembers] = useState<TeamMember[]>([])
  const [tasks, setTasks] = useState<BusinessTask[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    Promise.all([listRecords<TeamMember>('team-members'), listRecords<BusinessTask>('tasks')])
      .then(([loadedMembers, loadedTasks]) => {
        if (!active) return
        setMembers(loadedMembers)
        setTasks(loadedTasks)
      })
      .catch((cause: unknown) => {
        if (active) setNotice(cause instanceof Error ? cause.message : 'Could not load team records.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useWorkspaceDataRefresh(async () => {
    const [loadedMembers, loadedTasks] = await Promise.all([
      listRecords<TeamMember>('team-members'),
      listRecords<BusinessTask>('tasks'),
    ])
    setMembers(loadedMembers)
    setTasks(loadedTasks)
  }, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh team records.'))
  const normalized = query.trim().toLowerCase()
  const filtered = useMemo(() => members.filter((member) =>
    `${member.name} ${member.email} ${member.role} ${member.permission}`.toLowerCase().includes(normalized),
  ), [members, normalized])

  const saveMember = async (input: TeamMemberInput) => {
    if (modal?.kind !== 'form') return
    try {
      if (modal.member) {
        const saved = await updateRecord<TeamMember>('team-members', modal.member.id, { ...modal.member, ...input, initials: memberInitials(input.name) })
        setMembers((current) => current.map((member) => member.id === saved.id ? saved : member))
      } else {
        const saved = await createRecord<TeamMember>('team-members', { ...input, initials: memberInitials(input.name) })
        setMembers((current) => [saved, ...current])
      }
      setNotice(modal.member ? 'Team member updated.' : 'Team member added.')
      setModal(null)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not save this team member.')
    }
  }

  const deleteMember = async () => {
    if (modal?.kind !== 'delete') return
    const isFoundingPartner = modal.member.id === 'member-jordan' || modal.member.id === 'member-alex'
    if (isFoundingPartner && members.length <= 2) {
      setNotice('The two partner accounts cannot be removed.')
      setModal(null)
      return
    }
    try {
      await deleteRecord('team-members', modal.member.id)
      setMembers((current) => current.filter((member) => member.id !== modal.member.id))
      setNotice('Team member removed.')
      setModal(null)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not remove this team member.')
    }
  }

  return (
    <div className="page-content team-page">
      <div className="projects-demo-note"><span className="demo-indicator" /> Team records are stored in the workspace database.</div>
      <header className="team-page-header">
        <div><p className="eyebrow">YOUR PEOPLE</p><h1>Team</h1><p>Manage members, responsibilities and workspace access.</p></div>
        <button className="project-primary-button" onClick={() => setModal({ kind: 'form' })}>＋ Add member</button>
      </header>
      {notice && <div className="team-notice" role="status">{notice}<button aria-label="Dismiss" onClick={() => setNotice('')}>×</button></div>}
      {loading && <p role="status">Loading team records…</p>}
      <div className="team-toolbar">
        <label className="team-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search team members..." /></label>
        <span>{filtered.length} member{filtered.length === 1 ? '' : 's'}</span>
      </div>
      {filtered.length ? (
        <section className="team-grid">
          {filtered.map((member) => {
            const memberTasks = tasks.filter((task) => task.assignee === member.name && !task.archivedAt)
            const completed = memberTasks.filter((task) => task.status === 'Done').length
            return (
              <article className="panel team-card" key={member.id}>
                <div className="team-card-top"><span className={`team-avatar ${member.initials === 'AL' ? 'alex' : ''}`}>{member.initials}</span><span className={`team-status ${member.status.toLowerCase()}`}>{member.status}</span></div>
                <h2>{member.name}</h2><p className="team-email">{member.email}</p>
                <dl className="team-details"><div><dt>Role</dt><dd>{member.role}</dd></div><div><dt>Access</dt><dd>{member.permission}</dd></div></dl>
                <div className="team-task-summary"><span><strong>{completed}</strong> completed</span><span><strong>{memberTasks.length - completed}</strong> open</span></div>
                <div className="team-card-actions"><button onClick={() => setModal({ kind: 'form', member })}>Edit</button><button className="danger-link" onClick={() => setModal({ kind: 'delete', member })}>Remove</button></div>
              </article>
            )
          })}
        </section>
      ) : (
        <div className="panel team-empty"><h2>No team members found</h2><p>Try another search or add a member.</p><button className="project-primary-button" onClick={() => setModal({ kind: 'form' })}>Add member</button></div>
      )}
      {modal?.kind === 'form' && <TeamForm member={modal.member} onCancel={() => setModal(null)} onSave={saveMember} />}
      {modal?.kind === 'delete' && (
        <div className="team-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null) }}>
          <section className="team-modal team-confirmation" role="dialog" aria-modal="true" aria-labelledby="delete-member-title">
            <h2 id="delete-member-title">Remove team member?</h2><p><strong>{modal.member.name}</strong> will lose workspace access in this demo session.</p>
            <div><button className="project-secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="team-danger-button" onClick={deleteMember}>Remove member</button></div>
          </section>
        </div>
      )}
    </div>
  )
}

function TeamForm({ member, onCancel, onSave }: { member?: TeamMember; onCancel: () => void; onSave: (input: TeamMemberInput) => Promise<void> }) {
  const dialogRef = useRef<HTMLElement>(null)
  const [name, setName] = useState(member?.name ?? '')
  const [email, setEmail] = useState(member?.email ?? '')
  const [role, setRole] = useState<TeamRole>(member?.role ?? 'Project Manager')
  const [permission, setPermission] = useState<TeamPermission>(member?.permission ?? 'Projects and tasks')
  const [status, setStatus] = useState<'Active' | 'Invited'>(member?.status ?? 'Invited')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  // Native form handling keeps validation and keyboard behavior consistent.
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (savingRef.current) return
    if (!name.trim()) { setError('Enter a member name.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return }
    savingRef.current = true
    setSaving(true)
    try {
      await onSave({ name: name.trim(), email: email.trim(), role, permission, status })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="team-modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onCancel() }}>
      <section ref={dialogRef} className="team-modal" role="dialog" aria-modal="true" aria-labelledby="team-form-title">
        <header><div><p>TEAM MEMBER</p><h2 id="team-form-title">{member ? 'Edit member' : 'Add member'}</h2></div><button aria-label="Close" disabled={saving} onClick={onCancel}>×</button></header>
        <form onSubmit={handleSubmit}>
          <label><span>Name *</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Full name" /></label>
          <label><span>Email *</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /></label>
          <label><span>Role</span><select value={role} onChange={(event) => setRole(event.target.value as TeamRole)}>{teamRoles.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Permissions</span><select value={permission} onChange={(event) => setPermission(event.target.value as TeamPermission)}>{teamPermissions.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value as 'Active' | 'Invited')}><option>Active</option><option>Invited</option></select></label>
          {error && <p className="team-form-error" role="alert">{error}</p>}
          <footer><button type="button" className="project-secondary-button" disabled={saving} onClick={onCancel}>Cancel</button><button type="submit" disabled={saving} className="project-primary-button">{saving ? 'Saving…' : member ? 'Save changes' : 'Add member'}</button></footer>
        </form>
      </section>
    </div>
  )
}
