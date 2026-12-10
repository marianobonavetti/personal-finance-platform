# Architecture

Summary of the decisions taken in December 2026. The full discussion (in Spanish)
lives in the project's architecture document.

## Shape

```
apps/web  (React + Vite PWA, SQLite WASM, local-first)  ──HTTPS──▶  apps/api (Hono BFF on Cloudflare Workers)
                                                                        │
                                                                        ▼
                                                        Supabase (Postgres + Auth), RLS on every table
```

- **TypeScript everywhere**, pnpm monorepo. The domain package is pure and runs
  unchanged on the phone and on the server.
- **Hexagonal / clean architecture**: `domain` (entities, value objects, rules) ←
  `application` (use cases and ports) ← adapters (Postgres, memory, HTTP) ← apps
  (composition roots). dependency-cruiser fails the build if a layer imports
  outwards.
- **BFF only**: the web app never calls Supabase directly; it talks to `apps/api`,
  which verifies the Supabase JWT and queries Postgres.
- **Multi-tenant from day one**: every table carries `user_id`, RLS policies
  restrict rows to `auth.uid()`, and the BFF runs queries as the `authenticated`
  role with the caller's claims so the policies apply to it as well.

## Offline sync

- Writes go to the local SQLite store and to an outbox, each with an idempotent
  `opId`.
- `push` sends outbox operations; the server applies them with per-field
  last-writer-wins, ordered by a Hybrid Logical Clock (HLC), and records them in
  a change sequence.
- `pull` returns changes after a cursor (the last sequence number seen).
- Deletes are tombstones. No event sourcing and no CRDT library.

## Hosting and cost

- Cloudflare Workers for the BFF and for the static web app; Supabase free plan
  (São Paulo). Cost starts at USD 0/month.
- Supabase pauses idle free projects: a daily ping and a scheduled `pg_dump` to R2
  are planned for phase 3.
