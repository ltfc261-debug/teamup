export const documentCategories = ['Contract', 'Proposal', 'Invoice', 'Brief', 'Design', 'Handbook', 'Other'] as const
export type DocumentCategory = (typeof documentCategories)[number]

export type WorkspaceDocument = {
  id: string
  name: string
  category: DocumentCategory
  description: string
  size: number
  type: string
  uploadedBy: 'Jordan Miller' | 'Alex Lee'
  uploadedAt: string
  url?: string
}
