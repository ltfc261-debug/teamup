export const teamRoles = ['Partner', 'Project Manager', 'Designer', 'Developer', 'Client Coordinator'] as const
export const teamPermissions = ['Full access', 'Projects and tasks', 'View only'] as const

export type TeamRole = (typeof teamRoles)[number]
export type TeamPermission = (typeof teamPermissions)[number]

export type TeamMember = {
  id: string
  name: string
  email: string
  role: TeamRole
  permission: TeamPermission
  initials: string
  status: 'Active' | 'Invited'
  createdAt: string
}

export type TeamMemberInput = Omit<TeamMember, 'id' | 'initials' | 'createdAt'>
