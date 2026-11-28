# Roadmap: TEAM UP

## Overview

Phase 2A delivers the functional upgrade without adding backend services or changing the existing visual design. The work establishes one persisted shared store, completes shared module workflows and calculations, then adds data safety and verification.

## Phases

- [ ] **Phase 1: Shared Data Foundation** - Establish one typed, versioned, locally persisted data foundation behind a replaceable repository boundary.
- [ ] **Phase 2: Shared Module Workflows** - Make module records, relationships, CRUD, dashboard metrics, and reports work consistently across the dashboard.
- [ ] **Phase 3: Data Safety and Release Verification** - Add backup, import/reset safety, preserve the current UI, and verify the complete upgrade.

## Phase Details

### Phase 1: Shared Data Foundation
**Goal**: TEAM UP has a single typed data source that persists safely across refreshes
**Depends on**: Nothing (first phase)
**Requirements**: DATA-01, DATA-02, DATA-03, DATA-04, ARCH-01
**Success Criteria** (what must be TRUE):
  1. After the app is refreshed, previously entered records are still present.
  2. Demo records appear on first launch only and normal startup never replaces existing user data.
  3. Persisted data has a version, supported migrations preserve records, and invalid persisted data produces an explicit error instead of silent corruption.
  4. Page components use shared repositories/services for records rather than directly depending on localStorage details.
**Plans**: TBD

### Phase 2: Shared Module Workflows
**Goal**: Users can manage and verify shared business records consistently across every existing module
**Depends on**: Phase 1
**Requirements**: SYNC-01, SYNC-02, DASH-01, DASH-02, DASH-03, CRUD-01, CRUD-02
**Success Criteria** (what must be TRUE):
  1. Existing Overview, Projects, Tasks, Calendar, Clients, Finance, Invoices, Reports, Team, Documents, and Settings areas read and update the same records.
  2. Users can create, view, edit, and delete applicable records, and invalid values or broken relationships are rejected with visible feedback.
  3. Creating or changing a related record keeps project, task, client, invoice, document, team, and calendar relationships valid.
  4. Dashboard and report totals and charts update from shared records, including project status, pending and overdue tasks, revenue, expenses, net profit, and outstanding invoices without counting invoice revenue twice.
**Plans**: TBD
**UI hint**: yes

### Phase 3: Data Safety and Release Verification
**Goal**: Users can safely back up and restore local data while the existing responsive interface remains intact
**Depends on**: Phase 2
**Requirements**: BACK-01, BACK-02, BACK-03, UI-01, TEST-01, TEST-02, TEST-03
**Success Criteria** (what must be TRUE):
  1. Settings exports all application data as a JSON backup and restores a valid backup only after confirmation.
  2. Invalid backup data is rejected, and demo reset occurs only after explicit confirmation.
  3. Automated checks cover CRUD, refresh persistence, cross-module synchronization, and backup/restore behavior.
  4. The existing layouts remain usable on mobile and desktop, with lint and build passing.
**Plans**: TBD
**UI hint**: yes

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Shared Data Foundation | 0/0 | Not started | - |
| 2. Shared Module Workflows | 0/0 | Not started | - |
| 3. Data Safety and Release Verification | 0/0 | Not started | - |

---
*Roadmap created: 2026-11-28*
