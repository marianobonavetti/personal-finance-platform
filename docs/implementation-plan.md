# Implementation plan

Personal expense and investment tracker: an offline-first PWA for Android (installed
from Chrome), a BFF on Cloudflare Workers and Supabase Postgres. The architecture
rationale lives in [docs/architecture.md](architecture.md); this document is the
delivery plan.

Each phase ends with something usable and is shipped as one or more small pull
requests. A phase is done when every "done when" check holds on `main`.

## Phase 0: skeleton

Goal: a repository where every later feature has an obvious place to go, with the
quality gates already enforced, and both apps deployable.

| #   | Deliverable                                                                                                          | Done when                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 0.1 | pnpm monorepo, strict TypeScript, ESLint, Prettier, dependency-cruiser, Vitest                                       | `pnpm check` runs format, lint, types, dependency rules and tests             |
| 0.2 | `packages/domain`: `Money`, `LocalDate`, branded ids, `Account`, `Category`, `Transaction`, HLC, per-field LWW merge | Domain tests pass and the package has zero runtime dependencies               |
| 0.3 | `supabase/migrations`: `accounts`, `categories`, `transactions`, all keyed by `user_id` with RLS                     | A test on PGlite proves a user can neither read nor write another user's rows |
| 0.4 | `apps/api` (Hono BFF): `/health`, Supabase JWT verification, `/v1/me`, CORS                                          | Integration tests cover public, unauthenticated and authenticated requests    |
| 0.5 | `apps/web`: installable PWA shell (React + Vite) that shows the BFF status                                           | Builds, has a manifest and a service worker, works offline after first load   |
| 0.6 | GitHub Actions: CI on every PR; deploy of `api` and `web` to Cloudflare on merge to `main`                           | CI green on the PR; deploy jobs run once the Cloudflare secrets exist         |

Needed from Marian to close phase 0 (not to merge the PR):

- A Supabase project (free plan, São Paulo region). Share the project URL; the
  database password and secret key go to GitHub repository secrets, never chat.
- A Cloudflare account and an API token with "Workers Scripts: Edit", stored as the
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

## Phase 1: manual expenses, offline

Goal: record a cash expense on the phone in airplane mode and see it on the server
when the network comes back.

Built in two steps, both in PR 2: **1a** (sync core and BFF: domain codecs, use
cases, protocol, migration, Postgres adapter, auth and sync endpoints) and **1b**
(the web client: SQLite WASM store, outbox, sync loop and screens).

- `packages/application`: use cases (`RecordExpense`, `EditTransaction`,
  `VoidTransaction`, `ListTransactions`, `ApplyPush`, `PullChanges`) and their ports
  (repositories, `Clock`, `IdGenerator`, `ChangeLog`).
- `packages/sync-protocol`: Zod schemas for `POST /v1/sync/push` and
  `GET /v1/sync/pull?cursor=`, shared by web and api.
- Sync model: client outbox with idempotent `opId`, per-field LWW with HLC,
  tombstones for deletes, a server-side change sequence used as pull cursor.
  Re-sending a change is a no-op because a field only changes when the incoming
  HLC is newer, so the server needs no table of applied operations. Pushes for
  one user are serialized with an advisory lock so the cursor never skips rows.
  Every merged record is re-validated by the domain before it is stored; invalid
  changes are rejected one by one without failing the rest of the push.
- `packages/adapters-postgres`: Drizzle schema mirroring the migrations; each request
  runs in a transaction with `set local role authenticated` and
  `request.jwt.claims` set, so RLS applies to the BFF as well.
- `packages/adapters-memory`: in-memory repositories for fast use case tests.
- `apps/web`: SQLite WASM (OPFS) local store, outbox, background sync, sign-in
  through the BFF (the web app never talks to Supabase directly), screens in
  Spanish for adding an expense, listing movements and managing accounts and
  categories.
- Migration adding sync columns (`field_versions`, `deleted_at`, change sequence).

Done when: an expense recorded offline appears in Postgres after reconnecting, the
same push sent twice creates it once, and two devices editing different fields of
the same movement converge.

## Phase 2: Banco Provincia import

Goal: stop typing what the bank already knows.

- Parser for the BIP movements export (format to be confirmed by Marian; likely
  PDF) and for the credit card statement PDF, including installments ("cuotas").
- Import pipeline: upload, parse, preview, de-duplicate against existing
  movements, confirm. Imported rows carry `source = IMPORT` and a stable external
  hash so re-importing the same file is a no-op.
- Categorization rules (description contains / matches, amount ranges) applied on
  import, editable from the UI.
- Parsing runs in the BFF (or the browser, if the PDF library is light enough) and
  is tested against anonymized sample files kept in the repository.

Done when: importing the same statement twice yields the same movements once and
most known merchants land in the right category.

## Phase 3: reports and budget

- Monthly spending by category, income vs. expenses, multi-currency totals using
  DolarAPI rates (official, MEP, CCL, blue) stored per day.
- Monthly budget per category with progress and alerts.
- Optional real-time nudge (WebSocket on the BFF) that triggers a pull on other
  devices; built on top of the same sync, not a second channel.
- Supabase keep-alive ping and a scheduled `pg_dump` to R2 for backups.

## Phase 4: investments

- Holdings and trades per broker/exchange, valued in ARS and USD.
- Read-only connectors where an API exists (IOL, PPI, Binance, BingX, Nexo Pro);
  file import for the rest (Balanz, Cocos, Bull Market, Nexo app).
- Net worth view: accounts plus investments over time.

## Cross-cutting rules

- Code, identifiers, comments and commits in English; UI copy may be in Spanish.
- Hexagonal layering, enforced by dependency-cruiser:
  `domain` ← `application` ← `adapters-*` ← `apps/*`. The domain imports nothing.
- Every table has `user_id` and RLS, even while there is a single user.
- Amounts are integers in minor units (`bigint`), never floats. Dates of movements
  are calendar dates (`YYYY-MM-DD`), not instants.
- Secrets live in GitHub/Cloudflare secrets or `.dev.vars`, never in the repository.
