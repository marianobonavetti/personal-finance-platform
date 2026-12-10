# Notes for AI assistants

- Read `docs/implementation-plan.md` and `docs/architecture.md` before changing structure.
- Code, names, comments and commits in English. UI text in Spanish (es-AR).
- Keep `packages/domain` free of imports outside itself; put I/O behind ports.
- Every new table: `user_id uuid not null default auth.uid()`, RLS enabled, policies
  for select/insert/update/delete, and a PGlite test in `supabase/test`.
- Run `pnpm check` before committing; it must pass.
