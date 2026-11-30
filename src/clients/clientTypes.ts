import type { ProjectPartner } from '../projects/projectTypes'

export const clientStatuses = ['Lead', 'Prospect', 'Active', 'Inactive', 'Archived'] as const
export const clientSources = ['Referral', 'Website', 'Social Media', 'Direct Contact', 'Other'] as const
export const clientTypes = ['Individual', 'Organization'] as const
export const leadStages = [
  'New Lead',
  'Contacted',
  'Requirements Collected',
  'Quotation Sent',
  'Negotiation',
  'Won',
  'Lost',
] as const
export const communicationTypes = ['Phone call', 'Meeting', 'Email', 'WhatsApp', 'Requirements discussion', 'Other'] as const

export type ClientStatus = (typeof clientStatuses)[number]
export type ClientSource = (typeof clientSources)[number]
export type ClientType = (typeof clientTypes)[number]
export type LeadStage = (typeof leadStages)[number]
export type CommunicationType = (typeof communicationTypes)[number]
export type ClientSort = 'newest' | 'name' | 'lastContact' | 'nextFollowUp'

export type ClientCommunication = {
  id: string
  date: string
  type: CommunicationType
  summary: string
  nextAction: string
  recordedBy: ProjectPartner
  createdAt: string
}

export type ClientFollowUp = {
  id: string
  title: string
  date: string
  assignedPartner: ProjectPartner
  completed: boolean
  calendarEventId: string
  createdAt: string
  completedAt?: string
}

export type Client = {
  id: string
  currency?: 'INR' | 'USD'
  contactName: string
  companyName?: string
  email?: string
  phone?: string
  address?: string
  type: ClientType
  status: ClientStatus
  source: ClientSource
  assignedPartner: ProjectPartner
  requirements: string
  internalNotes: string
  dateAdded: string
  lastContactDate?: string
  nextFollowUpDate?: string
  linkedProjectIds: string[]
  linkedQuotationIds: string[]
  linkedInvoiceIds: string[]
  communications: ClientCommunication[]
  followUps: ClientFollowUp[]
  leadStage: LeadStage
  lastStageChangedAt: string
  estimatedProjectValue?: number
  archivedFromStatus?: Exclude<ClientStatus, 'Archived'>
  createdAt: string
  updatedAt: string
}

export type ClientInput = Omit<
  Client,
  | 'id'
  | 'dateAdded'
  | 'linkedQuotationIds'
  | 'linkedInvoiceIds'
  | 'communications'
  | 'followUps'
  | 'lastStageChangedAt'
  | 'archivedFromStatus'
  | 'createdAt'
  | 'updatedAt'
> & {
  linkedProjectIds?: string[]
}
