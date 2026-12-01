import {
  createDemoCalendarEvent,
  listDemoCalendarEvents,
  updateDemoCalendarEvent,
} from '../calendar/calendarDemoService'
import type { CalendarEventInput } from '../calendar/calendarTypes'
import { listDemoProjects } from '../projects/projectDemoRepository'
import type { Project } from '../projects/projectTypes'
import type {
  Client,
  ClientCommunication,
  ClientFollowUp,
  ClientInput,
  LeadStage,
} from './clientTypes'

const demoClients: Client[] = []
const deletedDemoClientIds = new Set<string>()
const deletedProjectLinkIds = new Set<string>()

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function clientIdForName(value: string): string {
  return `client:${encodeURIComponent(normalizedName(value))}`
}

function localDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function copyClient(client: Client): Client {
  return {
    ...client,
    linkedProjectIds: [...client.linkedProjectIds],
    linkedQuotationIds: [...client.linkedQuotationIds],
    linkedInvoiceIds: [...client.linkedInvoiceIds],
    communications: client.communications.map((entry) => ({ ...entry })),
    followUps: client.followUps.map((followUp) => ({ ...followUp })),
  }
}

function seedProjectClients(projects: Project[]): void {
  for (const project of projects) {
    if (deletedProjectLinkIds.has(project.id)) continue
    const id = clientIdForName(project.clientName)
    if (deletedDemoClientIds.has(id)) continue
    let client = demoClients.find((item) => item.linkedProjectIds.includes(project.id))
      ?? demoClients.find((item) => item.id === id)
    if (!client) {
      const activeProject = !project.archivedAt && project.status !== 'Completed'
      const status = project.archivedAt ? 'Archived' : activeProject ? 'Active' : 'Inactive'
      const timestamp = project.updatedAt
      client = {
        id,
        contactName: project.clientName,
        companyName: project.clientName,
        ...(project.clientContact?.email ? { email: project.clientContact.email } : {}),
        ...(project.clientContact?.phone ? { phone: project.clientContact.phone } : {}),
        type: 'Organization',
        status,
        source: 'Other',
        assignedPartner: project.assignedPartner,
        requirements: project.requirements,
        internalNotes: project.internalNotes.join('\n'),
        dateAdded: project.createdAt.slice(0, 10),
        lastContactDate: timestamp.slice(0, 10),
        linkedProjectIds: [],
        linkedQuotationIds: [],
        linkedInvoiceIds: [],
        communications: [],
        followUps: [],
        leadStage: activeProject || project.status === 'Completed' ? 'Won' : 'New Lead',
        lastStageChangedAt: timestamp,
        ...(project.archivedAt ? { archivedFromStatus: 'Inactive' as const } : {}),
        createdAt: project.createdAt,
        updatedAt: timestamp,
      }
      demoClients.push(client)
    }
    if (!client.linkedProjectIds.includes(project.id)) client.linkedProjectIds.push(project.id)
  }
}

function findClient(id: string): Client | undefined {
  return demoClients.find((client) => client.id === id)
}

function findFollowUp(client: Client, followUpId: string): ClientFollowUp | undefined {
  return client.followUps.find((followUp) => followUp.id === followUpId)
}

function buildFollowUpEvent(client: Client, title: string, date: string, assignedPartner: ClientFollowUp['assignedPartner']): CalendarEventInput {
  return {
    title,
    description: `Client follow-up · ${client.contactName}`,
    category: 'Client follow-up',
    startDate: date,
    startTime: '',
    endDate: date,
    endTime: '',
    allDay: true,
    relatedClientId: client.id,
    assignedPartner,
    status: 'Scheduled',
    reminder: 'None',
  }
}

export function listDemoClients(): Client[] {
  seedProjectClients(listDemoProjects())
  return demoClients.map(copyClient)
}

export function addDemoClientInvoiceLink(clientId: string, invoiceId: string): boolean {
  const client = findClient(clientId)
  if (!client) return false
  if (!client.linkedInvoiceIds.includes(invoiceId)) {
    client.linkedInvoiceIds.push(invoiceId)
    client.updatedAt = new Date().toISOString()
  }
  return true
}

export function removeDemoClientInvoiceLink(clientId: string, invoiceId: string): boolean {
  const client = findClient(clientId)
  if (!client) return false
  const invoiceIndex = client.linkedInvoiceIds.indexOf(invoiceId)
  if (invoiceIndex >= 0) {
    client.linkedInvoiceIds.splice(invoiceIndex, 1)
    client.updatedAt = new Date().toISOString()
  }
  return true
}

export function createDemoClient(input: ClientInput): Client {
  const timestamp = new Date().toISOString()
  const client: Client = {
    ...input,
    id: `client-${crypto.randomUUID()}`,
    dateAdded: localDateString(new Date()),
    linkedProjectIds: [...new Set(input.linkedProjectIds ?? [])],
    linkedQuotationIds: [],
    linkedInvoiceIds: [],
    communications: [],
    followUps: [],
    lastStageChangedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  demoClients.unshift(client)
  return copyClient(client)
}

export function updateDemoClient(id: string, input: ClientInput): Client | undefined {
  const client = findClient(id)
  if (!client) return undefined

  const timestamp = new Date().toISOString()
  const updated: Client = {
    ...client,
    ...input,
    id,
    linkedProjectIds: [...new Set(input.linkedProjectIds ?? client.linkedProjectIds)],
    linkedQuotationIds: [...client.linkedQuotationIds],
    linkedInvoiceIds: [...client.linkedInvoiceIds],
    communications: client.communications.map((entry) => ({ ...entry })),
    followUps: client.followUps.map((followUp) => ({ ...followUp })),
    lastStageChangedAt: input.leadStage !== client.leadStage ? timestamp : client.lastStageChangedAt,
    updatedAt: timestamp,
  }
  for (const otherClient of demoClients) {
    if (otherClient.id !== id && input.linkedProjectIds) {
      otherClient.linkedProjectIds = otherClient.linkedProjectIds.filter((projectId) => !updated.linkedProjectIds.includes(projectId))
    }
  }
  const index = demoClients.findIndex((item) => item.id === id)
  demoClients[index] = updated
  return copyClient(updated)
}

export function deleteDemoClient(id: string): boolean {
  const index = demoClients.findIndex((client) => client.id === id)
  if (index < 0) return false
  deletedDemoClientIds.add(id)
  demoClients[index].linkedProjectIds.forEach((projectId) => deletedProjectLinkIds.add(projectId))
  demoClients.splice(index, 1)
  return true
}

export function archiveDemoClient(id: string): Client | undefined {
  const client = findClient(id)
  if (!client || client.status === 'Archived') return undefined
  const updated: Client = {
    ...client,
    archivedFromStatus: client.status,
    status: 'Archived',
    updatedAt: new Date().toISOString(),
  }
  const index = demoClients.findIndex((item) => item.id === id)
  demoClients[index] = updated
  return copyClient(updated)
}

export function restoreDemoClient(id: string): Client | undefined {
  const client = findClient(id)
  if (!client || client.status !== 'Archived') return undefined
  const { archivedFromStatus, ...rest } = client
  const updated: Client = {
    ...rest,
    status: archivedFromStatus ?? 'Inactive',
    updatedAt: new Date().toISOString(),
  }
  const index = demoClients.findIndex((item) => item.id === id)
  demoClients[index] = updated
  return copyClient(updated)
}

export function updateDemoLeadStage(id: string, stage: LeadStage): Client | undefined {
  const client = findClient(id)
  if (!client) return undefined
  const timestamp = new Date().toISOString()
  client.leadStage = stage
  client.lastStageChangedAt = timestamp
  client.updatedAt = timestamp
  return copyClient(client)
}

export function addDemoCommunication(
  id: string,
  input: Omit<ClientCommunication, 'id' | 'createdAt'>,
): ClientCommunication | undefined {
  const client = findClient(id)
  if (!client) return undefined
  const entry: ClientCommunication = {
    ...input,
    id: `communication-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  }
  client.communications.unshift(entry)
  client.lastContactDate = input.date
  client.updatedAt = new Date().toISOString()
  return { ...entry }
}

export function addDemoFollowUp(
  id: string,
  input: Omit<ClientFollowUp, 'id' | 'calendarEventId' | 'createdAt' | 'completed' | 'completedAt'>,
): ClientFollowUp | undefined {
  const client = findClient(id)
  if (!client || client.status === 'Archived') return undefined
  const calendarEvent = createDemoCalendarEvent(buildFollowUpEvent(client, input.title, input.date, input.assignedPartner))
  const followUp: ClientFollowUp = {
    ...input,
    id: `follow-up-${crypto.randomUUID()}`,
    calendarEventId: calendarEvent.id,
    completed: false,
    createdAt: new Date().toISOString(),
  }
  client.followUps.unshift(followUp)
  client.nextFollowUpDate = client.followUps
    .filter((item) => !item.completed)
    .map((item) => item.date)
    .sort()[0]
  client.updatedAt = new Date().toISOString()
  return { ...followUp }
}

export function completeDemoFollowUp(id: string, followUpId: string): ClientFollowUp | undefined {
  const client = findClient(id)
  const followUp = client && findFollowUp(client, followUpId)
  if (!client || !followUp || followUp.completed) return undefined

  const timestamp = new Date().toISOString()
  followUp.completed = true
  followUp.completedAt = timestamp
  const eventExists = listDemoCalendarEvents().some((event) => event.id === followUp.calendarEventId)
  if (eventExists) {
    updateDemoCalendarEvent(followUp.calendarEventId, {
      ...buildFollowUpEvent(client, followUp.title, followUp.date, followUp.assignedPartner),
      status: 'Completed',
    })
  }
  client.nextFollowUpDate = client.followUps
    .filter((item) => !item.completed)
    .map((item) => item.date)
    .sort()[0]
  client.updatedAt = timestamp
  return { ...followUp }
}

export function hasDuplicateDemoClient(
  email: string,
  phone: string,
  exceptId?: string,
): Client[] {
  const normalizePhone = (value: string) => value.replace(/\D/g, '')
  const normalizedEmail = email.trim().toLocaleLowerCase()
  const normalizedPhone = normalizePhone(phone)
  if (!normalizedEmail && !normalizedPhone) return []
  return listDemoClients().filter((client) => (
    client.id !== exceptId
    && ((normalizedEmail && client.email?.trim().toLocaleLowerCase() === normalizedEmail)
      || (normalizedPhone && client.phone && normalizePhone(client.phone) === normalizedPhone))
  ))
}

export function getDemoClientIdForProjectName(name: string): string {
  return clientIdForName(name)
}
