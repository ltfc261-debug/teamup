export const projectStatuses = [
  'Planning',
  'In Progress',
  'Testing',
  'Review',
  'Completed',
  'On Hold',
] as const

export const projectPriorities = ['Low', 'Medium', 'High', 'Urgent'] as const

export const projectCategories = [
  'Website',
  'Web App',
  'E-commerce',
  'Mobile App',
  'Other',
] as const

export const projectPartners = ['Jordan Miller', 'Alex Lee'] as const

export type ProjectStatus = (typeof projectStatuses)[number]
export type ProjectPriority = (typeof projectPriorities)[number]
export type ProjectCategory = (typeof projectCategories)[number]
export type ProjectPartner = (typeof projectPartners)[number]

export type ProjectContact = {
  email?: string
  phone?: string
}

export type Project = {
  id: string
  currency?: 'INR' | 'USD'
  name: string
  clientName: string
  clientContact?: ProjectContact
  description: string
  requirements: string
  category: ProjectCategory
  status: ProjectStatus
  priority: ProjectPriority
  progress: number
  startDate: string
  deadline: string
  budget: number
  amountReceived: number
  assignedPartner: ProjectPartner
  liveWebsiteUrl?: string
  githubUrl?: string
  vercelUrl?: string
  domainHostingNotes?: string
  technologies: string[]
  tasks: string[]
  deliverables: string[]
  issues: string[]
  internalNotes: string[]
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ProjectInput = Omit<
  Project,
  'id' | 'archivedAt' | 'createdAt' | 'updatedAt'
>

export type ProjectSort = 'newest' | 'deadline' | 'progress' | 'name'
