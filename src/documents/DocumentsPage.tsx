import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { createRecord, deleteRecord, listRecords } from '../api'
import { useWorkspaceDataRefresh } from '../hooks/useWorkspaceDataRefresh'
import { documentCategories, type DocumentCategory, type WorkspaceDocument } from './documentTypes'
import { formatDate as formatAppDate } from '../utils/formatting'
import './documents.css'

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'All categories' | DocumentCategory>('All categories')
  const [selected, setSelected] = useState<WorkspaceDocument | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceDocument | null>(null)
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    listRecords<WorkspaceDocument>('documents')
      .then((loaded) => { if (active) setDocuments(loaded) })
      .catch((cause: unknown) => {
        if (active) setNotice(cause instanceof Error ? cause.message : 'Could not load documents.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useWorkspaceDataRefresh(async () => {
    const loaded = await listRecords<WorkspaceDocument>('documents')
    setDocuments(loaded)
    setSelected((current) => current ? loaded.find((document) => document.id === current.id) ?? null : null)
  }, (cause) => setNotice(cause instanceof Error ? cause.message : 'Could not refresh documents.'))

  const filtered = useMemo(() => documents.filter((document) =>
    (category === 'All categories' || document.category === category)
    && `${document.name} ${document.description} ${document.category}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [category, documents, query])

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const saved = await createRecord<WorkspaceDocument>('documents', {
        name: file.name,
        category: category === 'All categories' ? 'Other' : category,
        description: 'File metadata stored in the workspace database; file content is available for this browser session only.',
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploadedBy: 'Jordan Miller',
        uploadedAt: new Date().toISOString(),
      })
      const document = { ...saved, url }
      setDocuments((current) => [document, ...current])
      setSelected(document)
      setNotice('Document metadata saved. File content is available only in this browser session.')
    } catch (cause) {
      URL.revokeObjectURL(url)
      setNotice(cause instanceof Error ? cause.message : 'Could not save document metadata.')
    } finally {
      event.target.value = ''
    }
  }

  const download = (document: WorkspaceDocument) => {
    if (!document.url) {
      setNotice('Demo documents are previews only. Upload a file to download it.')
      return
    }
    const link = window.document.createElement('a')
    link.href = document.url
    link.download = document.name
    link.click()
  }

  const remove = () => {
    if (!deleteTarget) return
    deleteRecord('documents', deleteTarget.id)
      .then(() => {
        if (deleteTarget.url) URL.revokeObjectURL(deleteTarget.url)
        setDocuments((current) => current.filter((item) => item.id !== deleteTarget.id))
        setDeleteTarget(null)
        setSelected(null)
        setNotice('Document metadata deleted.')
      })
      .catch((cause: unknown) => setNotice(cause instanceof Error ? cause.message : 'Could not delete the document.'))
  }

  return (
    <div className="page-content documents-page">
      <div className="projects-demo-note"><span className="demo-indicator" /> Document metadata is stored in the workspace database; file content remains browser-session-only.</div>
      <header className="documents-header"><div><p className="eyebrow">SHARED FILES</p><h1>Documents</h1><p>Contracts, briefs and handoff materials in one place.</p></div><button className="project-primary-button" onClick={() => fileRef.current?.click()}>＋ Upload document</button></header>
      <input ref={fileRef} className="visually-hidden" type="file" onChange={upload} />
      {notice && <div className="documents-notice" role="status">{notice}<button aria-label="Dismiss" onClick={() => setNotice('')}>×</button></div>}
      {loading && <p role="status">Loading documents…</p>}
      <div className="documents-toolbar">
        <label className="documents-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search documents..." /></label>
        <label><span className="visually-hidden">Filter category</span><select value={category} onChange={(event) => setCategory(event.target.value as 'All categories' | DocumentCategory)}><option>All categories</option>{documentCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {filtered.length ? (
        <section className="documents-list">
          {filtered.map((document) => (
            <article className="panel document-row" key={document.id}>
              <button className="document-main" onClick={() => setSelected(document)}>
                <span className="document-icon" aria-hidden="true">{document.name.split('.').pop()?.slice(0, 3).toUpperCase() ?? 'FILE'}</span>
                <span className="document-copy"><strong>{document.name}</strong><small>{document.category} · {formatSize(document.size)}</small></span>
              </button>
              <span className="document-owner">{document.uploadedBy}</span>
              <button className="document-action" onClick={() => download(document)}>Download</button>
              <button className="document-action danger-link" onClick={() => setDeleteTarget(document)}>Delete</button>
            </article>
          ))}
        </section>
      ) : (
        <div className="panel documents-empty"><h2>No documents found</h2><p>Try another search or upload a document.</p><button className="project-primary-button" onClick={() => fileRef.current?.click()}>Upload document</button></div>
      )}
      {selected && (
        <div className="documents-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}>
          <section className="documents-modal" role="dialog" aria-modal="true" aria-label={`Preview ${selected.name}`}>
            <header><div><p>{selected.category}</p><h2>{selected.name}</h2></div><button aria-label="Close" onClick={() => setSelected(null)}>×</button></header>
            <div className="document-preview">{selected.url && selected.type.startsWith('image/') ? <img src={selected.url} alt={selected.name} /> : <><span className="document-preview-mark">{selected.name.split('.').pop()?.toUpperCase()}</span><h3>{selected.name}</h3><p>{selected.description}</p>{selected.url ? <a href={selected.url} target="_blank" rel="noreferrer">Open in browser</a> : <small>This built-in demo preview represents the stored document.</small>}</>}</div>
            <dl className="document-meta"><div><dt>Uploaded by</dt><dd>{selected.uploadedBy}</dd></div><div><dt>Uploaded</dt><dd>{formatAppDate(selected.uploadedAt, { dateStyle: 'medium', timeStyle: 'short' })}</dd></div><div><dt>Size</dt><dd>{formatSize(selected.size)}</dd></div></dl>
          </section>
        </div>
      )}
      {deleteTarget && (
        <div className="documents-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteTarget(null) }}>
          <section className="documents-confirmation" role="dialog" aria-modal="true"><h2>Delete document?</h2><p><strong>{deleteTarget.name}</strong> will be removed from this demo workspace.</p><div><button className="project-secondary-button" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="documents-danger" onClick={remove}>Delete</button></div></section>
        </div>
      )}
    </div>
  )
}

function formatSize(bytes: number): string {
  if (bytes < 1000000) return `${Math.max(1, Math.round(bytes / 1000))} KB`
  return `${(bytes / 1000000).toFixed(1)} MB`
}
