import type { CalendarEvent, CalendarEventInput } from './calendarTypes'

const demoEvents: CalendarEvent[] = []

function copyEvent(event: CalendarEvent): CalendarEvent {
  return { ...event }
}

export function listDemoCalendarEvents(): CalendarEvent[] {
  return demoEvents.map(copyEvent)
}

export function createDemoCalendarEvent(input: CalendarEventInput): CalendarEvent {
  const timestamp = new Date().toISOString()
  const event: CalendarEvent = {
    ...input,
    id: `event-${crypto.randomUUID()}`,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  demoEvents.unshift(event)
  return copyEvent(event)
}

export function updateDemoCalendarEvent(id: string, input: CalendarEventInput): CalendarEvent | undefined {
  const index = demoEvents.findIndex((event) => event.id === id)
  if (index < 0) return undefined

  const updated: CalendarEvent = {
    ...demoEvents[index],
    ...input,
    id,
    updatedAt: new Date().toISOString(),
  }
  demoEvents[index] = updated
  return copyEvent(updated)
}

export function deleteDemoCalendarEvent(id: string): boolean {
  const index = demoEvents.findIndex((event) => event.id === id)
  if (index < 0) return false
  demoEvents.splice(index, 1)
  return true
}
