<!-- GSD:project-start source:PROJECT.md -->

## Project

**TEAM UP**

TEAM UP is an existing business management dashboard for teams coordinating projects, tasks, calendars, clients, finances, invoices, reports, team members, and documents. Phase 2A makes those existing modules operate on shared, locally persisted records while preserving the current interface.

**Core Value:** Business records entered once remain available after refresh and stay consistent wherever they are used in the dashboard.

### Constraints

- **Persistence**: Use browser localStorage for this phase — the user will connect MongoDB later.
- **Compatibility**: Preserve current pages, components, styles, animations, and responsive behavior.
- **Architecture**: Keep persistence behind a repository/service interface so the UI does not depend on localStorage details.
- **Data safety**: Startup must not overwrite existing user data; imports must be validated and confirmed before replacement.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->

## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.github/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
