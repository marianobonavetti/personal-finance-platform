# Personal finance platform

Offline-first expense and investment tracker for personal use: a PWA installed on
Android, a small BFF on Cloudflare Workers and Supabase (Postgres + Auth).

- [Implementation plan](docs/implementation-plan.md): phases and what "done" means.
- [Architecture](docs/architecture.md): layers, sync model, hosting.

## Layout

| Path                  | What it is                                                       |
| --------------------- | ---------------------------------------------------------------- |
| `packages/domain`     | Pure domain model: money, accounts, transactions, HLC, LWW merge |
| `apps/api`            | BFF (Hono on Cloudflare Workers). Verifies Supabase JWTs         |
| `apps/web`            | PWA (React + Vite). Talks only to the BFF                        |
| `supabase/migrations` | SQL migrations; tests run them on PGlite and check RLS           |

Dependencies point inwards only (`domain` ← `application` ← adapters ← apps);
`pnpm depcheck` enforces it.

## Getting started

Requirements: Node 22.12+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm check        # format, lint, typecheck, dependency rules, tests
pnpm build

cp apps/api/.dev.vars.example apps/api/.dev.vars
cp apps/web/.env.example apps/web/.env.local
pnpm dev:api      # http://localhost:8787 (needs Supabase settings in .dev.vars)
pnpm dev:web      # http://localhost:5173
```

Without a Supabase project, run `pnpm dev:api:memory` instead of `pnpm dev:api`: the
API keeps data in memory and any email signs in with the password `dev`.

## Deploy

`.github/workflows/deploy.yml` publishes both apps to Cloudflare after CI passes on
`main`, once these are configured in the repository settings:

- Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL`
  (Supabase transaction pooler, port 6543) and `SUPABASE_DB_URL` (session pooler,
  port 5432, used for migrations).
- Variables: `DEPLOY_ENABLED=true`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `ALLOWED_ORIGINS` (the web app URL) and `VITE_API_URL` (the API URL).

Database migrations live in `supabase/migrations`; the deploy workflow applies them
with `supabase db push` before publishing the API.

## Conventions

- Code, identifiers, comments and commit messages in English; UI copy in Spanish.
- Money is `bigint` minor units, never floats; movement dates are `YYYY-MM-DD`.
- Every table has `user_id` and RLS policies.
