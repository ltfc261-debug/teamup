# Phase 1: Shared Data Foundation - Context

**Gathered:** 2026-11-28
**Status:** Ready for planning
**Source:** PRD Express Path (.planning/REQUIREMENTS.md)

<domain>
## Phase Boundary

Establish the typed, versioned, locally persisted shared data foundation behind a replaceable repository/service boundary. The application must retain existing records on refresh and initialize demo data only when no prior data exists. Module-specific CRUD, dashboard calculations, backup/restore, and UI preservation verification remain in later roadmap phases.

</domain>

<decisions>
## Implementation Decisions

### Shared data
- The application uses one typed shared store for the records consumed by its modules.
- The store persists to localStorage and loads existing user data without replacing it during normal startup.
- Demo records are initialized only when no prior application data exists.
- Persisted data is versioned, and supported migrations preserve records or report invalid data explicitly.

### Storage boundary
- UI-facing business logic uses a repository/service interface rather than depending directly on localStorage.
- MongoDB, backend APIs, authentication servers, and cloud infrastructure are not implemented in this phase.

### Phase boundaries
- This phase delivers the shared data foundation only; shared module workflows and calculations are Phase 2, and backup/restore plus full verification are Phase 3.
- Existing visual design, pages, interactions, and responsive behavior must not be redesigned.

### the agent's Discretion
- Choose the store/context implementation, storage key, schema shape, migration strategy, and repository method signatures after inspecting existing types and demo services.
- Reuse existing identifiers and demo records where compatible; preserve existing user data and surface unrecoverable stored-data errors explicitly.
- Add focused tests using existing project conventions and avoid introducing a new testing framework unless the repository has none.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project scope
- `.planning/PROJECT.md` — project core value, constraints, and out-of-scope work.
- `.planning/ROADMAP.md` — phase boundaries and success criteria.
- `.planning/REQUIREMENTS.md` — testable requirements and phase mapping.

No external specs — requirements are captured in these planning artifacts.

</canonical_refs>

<specifics>
## Specific Ideas

- Startup should preserve any valid stored state rather than reseeding or overwriting it.
- The storage adapter must be replaceable without rewriting UI consumers.

</specifics>

<deferred>
## Deferred Ideas

- CRUD workflows, cross-module synchronization, and dynamic calculations are Phase 2.
- JSON backup/import/reset and complete lint/build/responsive verification are Phase 3.
- MongoDB-backed persistence is explicitly deferred to a future phase.

</deferred>

---

*Phase: 01-shared-data-foundation*
*Context gathered: 2026-11-28 via PRD Express Path*
