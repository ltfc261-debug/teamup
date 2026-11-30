import type { ProjectPartner } from '../projects/projectTypes'
import type { PaymentScheduleStatus } from '../finance/financeTypes'

export const eventCategories = [
  'Project deadline',
  'Client meeting',
  'Team meeting',
  'Website launch',
  'Task deadline',
  'Payment due date',
  'Client follow-up',
  'Personal reminder',
  'Other business event',
] as const

export const eventStatuses = ['Scheduled', 'Confirmed', 'Completed', 'Cancelled'] as const
export const eventReminders = ['None', '5 minutes before', '15 minutes before', '1 hour before', '1 day before'] as const

export type EventCategory = (typeof eventCategories)[number]
export type EventStatus = (typeof eventStatuses)[number]
export type EventReminder = (typeof eventReminders)[number]
export type CalendarView = 'month' | 'week' | 'day'

export type CalendarEvent = {
  id: string
  title: string
  description: string
  category: EventCategory
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  allDay: boolean
  relatedProjectId?: string
  relatedTaskId?: string
  relatedClientId?: string
  assignedPartner: ProjectPartner
  status: EventStatus
  reminder: EventReminder
  createdAt: string
  updatedAt: string
}

export type CalendarEventInput = Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'>

export type CalendarEntry = Omit<CalendarEvent, 'status'> & {
  status: EventStatus | PaymentScheduleStatus
  source: 'event' | 'project-deadline' | 'task-deadline' | 'payment-schedule'
  sourceId: string
}
