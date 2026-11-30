import type { Project, ProjectInput } from './projectTypes'

const demoProjects: Project[] = [
  {
    id: 'prj-northstar',
    name: 'Northstar Studio',
    clientName: 'Northstar Studio',
    clientContact: { email: 'hello@northstar.studio', phone: '+1 (415) 555-0182' },
    description: 'A new editorial website and brand home for an independent creative studio.',
    requirements: 'Accessible content system, responsive portfolio, and an easy-to-maintain journal.',
    category: 'Website',
    status: 'In Progress',
    priority: 'High',
    progress: 82,
    startDate: '2026-09-08',
    deadline: '2026-11-18',
    budget: 12800,
    amountReceived: 7600,
    assignedPartner: 'Jordan Miller',
    liveWebsiteUrl: 'https://northstar.example.com',
    githubUrl: 'https://github.com/teamup-demo/northstar-studio',
    vercelUrl: 'https://northstar-studio.vercel.app',
    domainHostingNotes: 'Client owns northstar.studio; DNS managed through Cloudflare.',
    technologies: ['React', 'TypeScript', 'Sanity'],
    tasks: ['Homepage handoff', 'Editorial CMS review'],
    deliverables: ['Brand website', 'CMS guide'],
    issues: [],
    internalNotes: ['Client prefers async review on Tuesdays.'],
    archivedAt: null,
    createdAt: '2026-09-08T09:00:00.000Z',
    updatedAt: '2026-10-25T14:30:00.000Z',
  },
  {
    id: 'prj-evergreen',
    name: 'Evergreen Goods',
    clientName: 'Evergreen Goods',
    clientContact: { email: 'team@evergreengoods.example', phone: '+1 (206) 555-0126' },
    description: 'A considered online shop for everyday home and garden essentials.',
    requirements: 'Product catalogue, accessible checkout, and simple inventory management.',
    category: 'E-commerce',
    status: 'Testing',
    priority: 'Urgent',
    progress: 64,
    startDate: '2026-08-12',
    deadline: '2026-12-02',
    budget: 18200,
    amountReceived: 12000,
    assignedPartner: 'Alex Lee',
    liveWebsiteUrl: 'https://evergreen.example.com',
    githubUrl: 'https://github.com/teamup-demo/evergreen-goods',
    vercelUrl: 'https://evergreen-goods.vercel.app',
    domainHostingNotes: 'Store domain renews in March. Hosting covered through launch.',
    technologies: ['Shopify', 'React', 'Figma'],
    tasks: ['Storefront QA', 'Mobile checkout pass'],
    deliverables: ['Online storefront', 'Launch checklist'],
    issues: ['Confirm shipping-rate edge cases with client.'],
    internalNotes: [],
    archivedAt: null,
    createdAt: '2026-08-12T10:15:00.000Z',
    updatedAt: '2026-10-24T11:00:00.000Z',
  },
  {
    id: 'prj-morrow',
    name: 'Morrow & Co. Brand Website',
    clientName: 'Morrow & Co.',
    clientContact: { email: 'studio@morrow.example', phone: '+1 (212) 555-0144' },
    description: 'A confident, minimal digital home for a boutique interior practice.',
    requirements: 'Project gallery, enquiry form, and refined mobile experience.',
    category: 'Website',
    status: 'Review',
    priority: 'Medium',
    progress: 91,
    startDate: '2026-07-14',
    deadline: '2026-11-05',
    budget: 9600,
    amountReceived: 7200,
    assignedPartner: 'Jordan Miller',
    liveWebsiteUrl: 'https://morrow.example.com',
    githubUrl: 'https://github.com/teamup-demo/morrow-brand',
    vercelUrl: 'https://morrow-brand.vercel.app',
    domainHostingNotes: 'Domain registration is with Namecheap; client manages billing.',
    technologies: ['Astro', 'TypeScript', 'Sanity'],
    tasks: ['Client review round', 'Publish launch copy'],
    deliverables: ['Brand website', 'CMS handoff'],
    issues: [],
    internalNotes: ['Final image selection is pending.'],
    archivedAt: null,
    createdAt: '2026-07-14T08:30:00.000Z',
    updatedAt: '2026-10-22T16:45:00.000Z',
  },
  {
    id: 'prj-kinfolk',
    name: 'Kinfolk Mobile',
    clientName: 'Kinfolk Health',
    clientContact: { email: 'product@kinfolk.example' },
    description: 'A companion app for finding local wellbeing practitioners.',
    requirements: 'Member profiles, searchable directory, and saved providers.',
    category: 'Mobile App',
    status: 'Planning',
    priority: 'Medium',
    progress: 12,
    startDate: '2026-10-29',
    deadline: '2027-01-26',
    budget: 24600,
    amountReceived: 8200,
    assignedPartner: 'Alex Lee',
    technologies: ['React Native', 'Figma'],
    tasks: ['Discovery workshop', 'Prototype sign-off'],
    deliverables: ['Clickable prototype', 'App'],
    issues: [],
    internalNotes: [],
    archivedAt: null,
    createdAt: '2026-10-10T12:15:00.000Z',
    updatedAt: '2026-10-21T09:20:00.000Z',
  },
  {
    id: 'prj-fieldnotes',
    name: 'Fieldnotes Dashboard',
    clientName: 'Fieldnotes Research',
    clientContact: { email: 'ops@fieldnotes.example', phone: '+1 (503) 555-0190' },
    description: 'An internal research dashboard that brings project insights into one place.',
    requirements: 'Role-aware views, searchable reports, and data export.',
    category: 'Web App',
    status: 'On Hold',
    priority: 'Low',
    progress: 38,
    startDate: '2026-05-04',
    deadline: '2026-12-15',
    budget: 15400,
    amountReceived: 7700,
    assignedPartner: 'Jordan Miller',
    githubUrl: 'https://github.com/teamup-demo/fieldnotes-dashboard',
    technologies: ['React', 'TypeScript', 'PostgreSQL'],
    tasks: ['Confirm scope update', 'Review report wireframes'],
    deliverables: ['Research dashboard', 'Admin guide'],
    issues: ['Waiting on revised data access requirements.'],
    internalNotes: ['Paused at the client’s request until November.'],
    archivedAt: null,
    createdAt: '2026-05-04T13:00:00.000Z',
    updatedAt: '2026-10-02T10:00:00.000Z',
  },
  {
    id: 'prj-sunday-table',
    name: 'Sunday Table',
    clientName: 'Sunday Table',
    clientContact: { email: 'hello@sundaytable.example' },
    description: 'A seasonal recipe and storytelling site for a neighbourhood cafe.',
    requirements: 'Editorial recipes, menu, and location details.',
    category: 'Website',
    status: 'Completed',
    priority: 'Low',
    progress: 100,
    startDate: '2026-03-02',
    deadline: '2026-05-20',
    budget: 6800,
    amountReceived: 6800,
    assignedPartner: 'Alex Lee',
    liveWebsiteUrl: 'https://sundaytable.example.com',
    technologies: ['Astro', 'Sanity'],
    tasks: ['Launch handoff'],
    deliverables: ['Website', 'Editor guide'],
    issues: [],
    internalNotes: [],
    archivedAt: null,
    createdAt: '2026-03-02T11:00:00.000Z',
    updatedAt: '2026-05-20T15:00:00.000Z',
  },
  {
    id: 'prj-archive-sample',
    name: 'Quiet Hours',
    clientName: 'Quiet Hours Co.',
    clientContact: {},
    description: 'A small landing page project, retained here as an archive example.',
    requirements: '',
    category: 'Website',
    status: 'Completed',
    priority: 'Low',
    progress: 100,
    startDate: '2025-11-03',
    deadline: '2025-12-12',
    budget: 4200,
    amountReceived: 4200,
    assignedPartner: 'Jordan Miller',
    technologies: ['Webflow'],
    tasks: [],
    deliverables: ['Landing page'],
    issues: [],
    internalNotes: [],
    archivedAt: '2026-01-20T10:00:00.000Z',
    createdAt: '2025-11-03T11:00:00.000Z',
    updatedAt: '2026-01-20T10:00:00.000Z',
  },
]

function copyProject(project: Project): Project {
  return {
    ...project,
    clientContact: { ...project.clientContact },
    technologies: [...project.technologies],
    tasks: [...project.tasks],
    deliverables: [...project.deliverables],
    issues: [...project.issues],
    internalNotes: [...project.internalNotes],
  }
}

export function listDemoProjects(): Project[] {
  return demoProjects.map(copyProject)
}

export function createDemoProject(input: ProjectInput): Project {
  const timestamp = new Date().toISOString()
  const project: Project = {
    ...input,
    id: `prj-${crypto.randomUUID()}`,
    clientContact: { ...input.clientContact },
    technologies: [...input.technologies],
    tasks: [...input.tasks],
    deliverables: [...input.deliverables],
    issues: [...input.issues],
    internalNotes: [...input.internalNotes],
    archivedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  demoProjects.unshift(project)
  return copyProject(project)
}

export function updateDemoProject(id: string, input: ProjectInput): Project | undefined {
  const index = demoProjects.findIndex((project) => project.id === id)
  if (index < 0) return undefined

  const updated: Project = {
    ...demoProjects[index],
    ...input,
    id,
    clientContact: { ...input.clientContact },
    technologies: [...input.technologies],
    tasks: [...input.tasks],
    deliverables: [...input.deliverables],
    issues: [...input.issues],
    internalNotes: [...input.internalNotes],
    updatedAt: new Date().toISOString(),
  }
  demoProjects[index] = updated
  return copyProject(updated)
}

export function archiveDemoProject(id: string): boolean {
  const project = demoProjects.find((item) => item.id === id)
  if (!project || project.archivedAt) return false
  const timestamp = new Date().toISOString()
  project.archivedAt = timestamp
  project.updatedAt = timestamp
  return true
}

export function restoreDemoProject(id: string): boolean {
  const project = demoProjects.find((item) => item.id === id)
  if (!project || !project.archivedAt) return false
  project.archivedAt = null
  project.updatedAt = new Date().toISOString()
  return true
}
