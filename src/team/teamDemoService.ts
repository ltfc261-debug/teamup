import type { TeamMember, TeamMemberInput } from './teamTypes'

const demoMembers: TeamMember[] = [
  {
    id: 'member-jordan',
    name: 'Jordan Miller',
    email: 'jordan@teamup.example',
    role: 'Partner',
    permission: 'Full access',
    initials: 'JM',
    status: 'Active',
    createdAt: '2026-01-12T09:00:00.000Z',
  },
  {
    id: 'member-alex',
    name: 'Alex Lee',
    email: 'alex@teamup.example',
    role: 'Partner',
    permission: 'Full access',
    initials: 'AL',
    status: 'Active',
    createdAt: '2026-01-12T09:00:00.000Z',
  },
]

function copy(member: TeamMember): TeamMember {
  return { ...member }
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}

export function listDemoTeamMembers(): TeamMember[] {
  return demoMembers.map(copy)
}

export function createDemoTeamMember(input: TeamMemberInput): TeamMember {
  const member: TeamMember = {
    ...input,
    id: `member-${crypto.randomUUID()}`,
    initials: initials(input.name),
    createdAt: new Date().toISOString(),
  }
  demoMembers.unshift(member)
  return copy(member)
}

export function updateDemoTeamMember(id: string, input: TeamMemberInput): TeamMember | undefined {
  const index = demoMembers.findIndex((member) => member.id === id)
  if (index < 0) return undefined
  demoMembers[index] = { ...demoMembers[index], ...input, initials: initials(input.name) }
  return copy(demoMembers[index])
}

export function deleteDemoTeamMember(id: string): boolean {
  if (demoMembers.length <= 2) return false
  const index = demoMembers.findIndex((member) => member.id === id)
  if (index < 0) return false
  demoMembers.splice(index, 1)
  return true
}
