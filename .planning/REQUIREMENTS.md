# Requirements: TEAM UP Phase 2A

**Defined:** 2026-11-28
**Core Value:** Business records entered once remain available after refresh and stay consistent wherever they are used in the dashboard.

## v1 Requirements

### Data Store

- [ ] **DATA-01**: The application uses one typed shared store for the records consumed by its modules.
- [ ] **DATA-02**: The store persists to localStorage and loads existing user data without replacing it during normal startup.
- [ ] **DATA-03**: Demo records are initialized only when no prior application data exists.
- [ ] **DATA-04**: Persisted data is versioned, and supported migrations preserve existing records or report invalid data explicitly.

### Module Synchronization

- [ ] **SYNC-01**: Overview, Projects, Tasks, Calendar, Clients, Finance, Invoices, Reports, Team, Documents, and Settings read and update the same shared records.
- [ ] **SYNC-02**: Create, update, and delete operations keep references between related records valid.

### Dashboard and Reports

- [ ] **DASH-01**: Overview and reports calculate project totals and statuses, pending and overdue tasks, revenue, expenses, net profit, and outstanding invoices from shared records.
- [ ] **DASH-02**: Relevant charts and totals update when their underlying records change.
- [ ] **DASH-03**: Invoice revenue and finance transactions are not double-counted.

### Record Management

- [ ] **CRUD-01**: Applicable modules support creating, reading, updating, and deleting their records using validated forms.
- [ ] **CRUD-02**: Invalid values and broken record relationships are rejected with visible feedback.

### Backup and Restore

- [ ] **BACK-01**: Settings can export all application data as a JSON backup.
- [ ] **BACK-02**: Settings validate an imported JSON backup and require confirmation before replacing current data.
- [ ] **BACK-03**: Settings can reset data to the demo dataset only after explicit confirmation.

### Architecture and Experience

- [ ] **ARCH-01**: UI-facing business logic uses a repository/service interface rather than depending directly on localStorage.
- [ ] **UI-01**: The existing visual design, pages, interactions, and responsive behavior are preserved.

### Verification

- [ ] **TEST-01**: Relevant automated checks cover CRUD, refresh persistence, cross-module synchronization, and backup/restore behavior.
- [ ] **TEST-02**: `npm run lint` and `npm run build` pass.
- [ ] **TEST-03**: Existing UI layouts remain usable on mobile and desktop.

## v2 Requirements

Deferred to a future phase.

### Remote Persistence

- **REMOTE-01**: Replace or extend the local repository with MongoDB-backed APIs without rewriting UI consumers.

## Out of Scope

| Feature | Reason |
|---------|--------|
| MongoDB implementation | The user will connect MongoDB later. |
| Backend APIs and authentication servers | Explicitly excluded from this phase. |
| Cloud infrastructure | Explicitly excluded from this phase. |
| Page rebuild or visual redesign | Existing UI and responsive behavior must be preserved. |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| DATA-01 | Pending roadmap | Pending |
| DATA-02 | Pending roadmap | Pending |
| DATA-03 | Pending roadmap | Pending |
| DATA-04 | Pending roadmap | Pending |
| SYNC-01 | Pending roadmap | Pending |
| SYNC-02 | Pending roadmap | Pending |
| DASH-01 | Pending roadmap | Pending |
| DASH-02 | Pending roadmap | Pending |
| DASH-03 | Pending roadmap | Pending |
| CRUD-01 | Pending roadmap | Pending |
| CRUD-02 | Pending roadmap | Pending |
| BACK-01 | Pending roadmap | Pending |
| BACK-02 | Pending roadmap | Pending |
| BACK-03 | Pending roadmap | Pending |
| ARCH-01 | Pending roadmap | Pending |
| UI-01 | Pending roadmap | Pending |
| TEST-01 | Pending roadmap | Pending |
| TEST-02 | Pending roadmap | Pending |
| TEST-03 | Pending roadmap | Pending |

**Coverage:**
- v1 requirements: 19 total
- Mapped to phases: 0
- Unmapped: 19

---
*Requirements defined: 2026-11-28*
*Last updated: 2026-11-28 after Phase 2A scope definition*
