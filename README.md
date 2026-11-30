# Team UP

Team UP is a React, TypeScript, and Vite business dashboard with an Express and
MongoDB backend.

## Run locally

Install frontend dependencies and start Vite:

```sh
npm install
npm run dev
```

Configure `backend/.env` from `backend/.env.example` with a MongoDB URI,
workspace ObjectId, and allowed frontend origin. The local `.env` file is
ignored by Git. Start the API from the repository root:

```sh
npm --prefix backend install
npm --prefix backend run dev
```

`GET /api/health` reports backend and database connectivity. The API provides
workspace-scoped CRUD at `/api/records/:resource` and dashboard metrics at
`/api/dashboard/summary`. The Vite proxy is for local development; production
requires a same-origin API proxy or equivalent deployment configuration.

## Persisted dashboard modules

The Overview and Reports read project/task/financial records from the API.
Projects, Tasks, Clients, Finance, Invoices, Calendar, Team, Documents
metadata, and Settings use the API for their current CRUD/read flows. Records
are scoped to the configured workspace ID. Task/project, client/project,
invoice/client/project, payment/client/project/invoice, and calendar
record references are checked within that workspace. Project deletion is
blocked while tasks reference it; client deletion is blocked while invoices or
financial records reference it; invoice deletion is blocked while payments
reference it. Payment creation uses workspace-scoped idempotency keys, and
refunds must match an active receipt's currency and remaining refundable
balance. API-backed pages refresh their records when a successful write emits
the shared workspace data-change event.

MongoDB collections are `users`, `workspaces`, `workspaceMembers`, `projects`,
`tasks`, `clients`, `invoices`, `transactions`, `calendarEvents`, `documents`,
`notifications`, `workspaceSettings`, and `auditLogs`. Payments, expenses, and
payment schedules share `transactions`, distinguished by resource type.
Invoice numbers are unique within a workspace.

Business records use a generic MongoDB `Mixed` payload schema with workspace,
resource, and record identifiers. It is not yet a complete production domain
schema or a multi-tenant authorization system. The backend deliberately refuses
to start with `NODE_ENV=production` until authentication and authorization are
implemented. A configured workspace ID is not a substitute for user access
control.

## Currency, dates, and migration

New monetary records default to INR. INR project budgets, client estimates,
payments, expenses, and payment schedules are stored as safe integer paise and
converted at the API boundary. Invoice totals and line items use integer minor
units. Dashboard and report calculations keep INR separate from legacy USD;
records without currency metadata are conservatively treated as USD. No
exchange rate is assumed and no legacy amount is relabeled or converted.

Shared presentation helpers use `en-IN`, `Asia/Kolkata`, and INR formatting.
The checked collections were empty during migration inspection, so no database
data was migrated or overwritten. Calendar reminders are configuration only;
no email, push, or background delivery is implemented.

Documents currently persist metadata only. The selected file's object URL and
binary content are browser-session-only; use object storage or GridFS before
relying on file persistence.

## Validation

```sh
npm run lint
npm run build
```

Run the backend separately with `npm --prefix backend run dev`. The MongoDB
connection, CRUD routes, currency paise conversion, relationship checks,
payment idempotency, refund limits, and invoice deletion protection were
exercised against the configured database. The production-startup guard is
intentional and should remain until authentication and workspace authorization
are implemented.
