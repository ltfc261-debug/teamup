import type { WorkspaceDocument } from './documentTypes'

const demoDocuments: WorkspaceDocument[] = [
  {
    id: 'doc-brand-guide',
    name: 'Northstar Brand Guide.pdf',
    category: 'Design',
    description: 'Core logo, typography and color guidance.',
    size: 2480000,
    type: 'application/pdf',
    uploadedBy: 'Jordan Miller',
    uploadedAt: '2026-10-24T11:20:00.000Z',
  },
  {
    id: 'doc-discovery-brief',
    name: 'Evergreen Discovery Brief.docx',
    category: 'Brief',
    description: 'Discovery findings and agreed storefront requirements.',
    size: 860000,
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    uploadedBy: 'Alex Lee',
    uploadedAt: '2026-10-20T14:10:00.000Z',
  },
  {
    id: 'doc-workflow',
    name: 'Team UP Working Agreement.pdf',
    category: 'Handbook',
    description: 'Partner workflow and review expectations.',
    size: 520000,
    type: 'application/pdf',
    uploadedBy: 'Jordan Miller',
    uploadedAt: '2026-09-12T09:30:00.000Z',
  },
]

export function listDemoDocuments(): WorkspaceDocument[] {
  return demoDocuments.map((document) => ({ ...document }))
}

export function addDemoDocument(input: Omit<WorkspaceDocument, 'id' | 'uploadedAt'>): WorkspaceDocument {
  const document = { ...input, id: `doc-${crypto.randomUUID()}`, uploadedAt: new Date().toISOString() }
  demoDocuments.unshift(document)
  return { ...document }
}

export function deleteDemoDocument(id: string): boolean {
  const index = demoDocuments.findIndex((document) => document.id === id)
  if (index < 0) return false
  demoDocuments.splice(index, 1)
  return true
}
