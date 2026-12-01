# Team UP

Team UP is a React, TypeScript, and Vite business dashboard with an Express and
MongoDB backend.

## Run locally

Install frontend dependencies and start Vite:

```sh
npm install
npm run dev
```

Configure `backend/.env` from `backend/.env.example`. The backend requires
`NODE_ENV`, `MONGODB_URI`, `MONGODB_DB_NAME`, and `CLIENT_ORIGIN`. Production
also requires `PORT`, which Render supplies; set `NODE_ENV=production` in the
Render service environment. The server binds to `0.0.0.0`. Keep the MongoDB URI
in Render environment variables; never commit `backend/.env`. The local `.env`
file is ignored by Git.

Create the first owner account from an interactive terminal:

```sh
npm --prefix backend install
npm --prefix backend run create-user
npm --prefix backend run dev
```

The provisioning command prompts for the account and workspace details and
does not echo the password. To retain records from an existing workspace,
provide its previous MongoDB ObjectId when prompted; leave it blank to create a
new workspace. There is no public registration endpoint.

`GET /api/health` reports backend and database connectivity. Login is handled
by `/api/auth/login` and logout by `/api/auth/logout`. Protected API requests
use an HttpOnly, expiring session cookie, a CSRF token for writes, and an
`X-Workspace-Id` header that the backend checks against the authenticated
user's MongoDB memberships on every request. `/api/records/:resource` and
`/api/dashboard/summary` reject unauthenticated requests. The Vite proxy is for
local development; production must serve the frontend over HTTPS and set
`CLIENT_ORIGIN` to its exact origin.

### Render environment

Set these variables on the backend web service:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB connection URI stored as a secret |
| `MONGODB_DB_NAME` | Database name |
| `CLIENT_ORIGIN` | `https://teamup-2417oi4i-ltfc261-4709.vercel.app` (exact HTTPS frontend origin, no path or trailing slash) |
| `PORT` | Provided automatically by Render |

After deployment, run `npm run create-user` from the backend service shell to
provision the first account. The password is prompted interactively and is
never placed in source control or command arguments. To add another user to an
existing workspace, run the command again and provide that workspace's
ObjectId; that account is added with the `member` role.

For a separately hosted frontend without a same-origin `/api` proxy, set the
frontend build variable `VITE_API_BASE_URL` to the backend origin, with or
without the `/api` suffix (for example, `https://teamup-tfsr.onrender.com` or
`https://teamup-tfsr.onrender.com/api`). The frontend normalizes either value
to the `/api` prefix used by the backend. Set the backend `CLIENT_ORIGIN` to
the exact frontend origin. Same-origin proxying is preferred
when frontend and backend use different registrable domains, because browsers
may block cross-site cookies.

## Persisted dashboard modules

The Overview and Reports read project/task/financial records from the API.
Projects, Tasks, Clients, Finance, Invoices, Calendar, Team, Documents
metadata, and Settings use the API for their current CRUD/read flows. Records
are scoped to a workspace that the authenticated user belongs to.
Task/project, client/project,
invoice/client/project, payment/client/project/invoice, and calendar
record references are checked within that workspace. Project deletion is
blocked while tasks reference it; client deletion is blocked while invoices or
financial records reference it; invoice deletion is blocked while payments
reference it. Payment creation uses workspace-scoped idempotency keys, and
refunds must match an active receipt's currency and remaining refundable
balance. API-backed pages refresh their records when a successful write emits
the shared workspace data-change event.

Authentication uses `authUsers`, `authWorkspaces`, `authMemberships`, and
`authSessions`. Session tokens and passwords are stored only as cryptographic
hashes. MongoDB collections for application records are `workspaceMembers`,
`projects`,
`tasks`, `clients`, `invoices`, `transactions`, `calendarEvents`, `documents`,
`notifications`, and `workspaceSettings`. Payments, expenses, and
payment schedules share `transactions`, distinguished by resource type.
Invoice numbers are unique within a workspace.

Business records use a generic MongoDB `Mixed` payload schema with workspace,
resource, and record identifiers. Authentication records are stored in separate
collections and are not exposed through generic record endpoints.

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
npm --prefix backend test
```

Run the backend separately with `npm --prefix backend run dev`. To run the
MongoDB integration test, set `RUN_MONGODB_INTEGRATION_TESTS=1` in the
environment and run `npm --prefix backend test`. It connects to a randomly
named temporary database and drops only that database afterward; MongoDB
credentials must have permission to create and drop databases. Do not point
integration tests at a database containing application data.
