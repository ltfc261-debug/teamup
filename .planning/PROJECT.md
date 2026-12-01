# TEAM UP

## What This Is

TEAM UP is an existing business management dashboard for teams coordinating projects, tasks, calendars, clients, finances, invoices, reports, team members, and documents. Phase 2A makes those existing modules operate on shared, locally persisted records while preserving the current interface.

## Core Value

Business records entered once remain available after refresh and stay consistent wherever they are used in the dashboard.

## Business Context

- **Customer**: Teams and business operators using TEAM UP to coordinate day-to-day work.
- **Revenue model**: Not specified.
- **Success metric**: Users can complete and verify core workflows across modules without data diverging or disappearing on refresh.

## Requirements

### Validated

- ✓ The application has existing dashboard areas for projects, tasks, calendar, clients, finance, invoices, reports, team, documents, and settings — existing UI scope.

### Active

- [ ] Use a centralized typed store with localStorage persistence, first-launch demo data, versioning, and safe migrations.
- [ ] Synchronize all modules through shared records and maintain valid relationships.
- [ ] Calculate dashboard and report metrics from shared records without double-counting invoice revenue.
- [ ] Provide validated CRUD operations for applicable records and functional backup, restore, and demo reset.
- [ ] Keep storage behind a repository/service boundary that can later be replaced by MongoDB APIs.
- [ ] Preserve the existing UI, responsive behavior, and features.
- [ ] Verify lint, build, CRUD, persistence, synchronization, backup/restore, and responsive layouts.

### Out of Scope

- MongoDB, backend APIs, authentication servers, and cloud infrastructure — explicitly deferred by the user.
- Rebuilding pages or redesigning the existing UI — existing visual behavior must be preserved.

## Context

- This is a brownfield React/TypeScript dashboard with existing page components, demo services, and domain types.
- The current request is a fast functional upgrade; reuse existing patterns and avoid introducing unrelated tooling or redesign work.
- Finance and invoice calculations must share a clear revenue source to avoid duplicate totals.

## Constraints

- **Persistence**: Use browser localStorage for this phase — the user will connect MongoDB later.
- **Compatibility**: Preserve current pages, components, styles, animations, and responsive behavior.
- **Architecture**: Keep persistence behind a repository/service interface so the UI does not depend on localStorage details.
- **Data safety**: Startup must not overwrite existing user data; imports must be validated and confirmed before replacement.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Use a centralized, versioned localStorage store | Shared records and refresh persistence are the core objective for this phase | — Pending |
| Keep repositories separate from business logic | Enables a future MongoDB API implementation without rewriting UI consumers | — Pending |
| Exclude backend, MongoDB, authentication servers, and cloud services | Explicitly deferred by the user | — Pending |
| Avoid counting invoices and finance transactions as the same revenue twice | Dashboard totals must represent actual revenue accurately | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition**:
1. Move validated requirements to Validated and record their phase.
2. Move invalidated requirements to Out of Scope with a reason.
3. Add newly discovered requirements and decisions.
4. Confirm the product description and core value remain accurate.

**After each milestone**:
1. Review the project context and core value.
2. Reassess constraints and out-of-scope decisions.
3. Update context based on shipped behavior and user feedback.

---
*Last updated: 2026-11-28 after Phase 2A scope initialization*
