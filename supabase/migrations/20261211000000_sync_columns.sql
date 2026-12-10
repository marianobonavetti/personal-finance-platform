-- Offline sync support.
--
-- * field_versions: HLC of the last write to each field (per-field last writer wins).
-- * deleted: tombstone; rows are never physically deleted by sync.
-- * sync_seq: position in a global change sequence, refreshed on every write. A
--   device pulls "rows of mine with sync_seq > cursor". Writers for one user are
--   serialized with an advisory lock (see the BFF), so positions are assigned in
--   commit order and a pull never skips a row.

create sequence public.sync_seq as bigint;
grant usage on sequence public.sync_seq to authenticated;

create function public.touch_synced_row() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.sync_seq := nextval('public.sync_seq');
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'categories', 'transactions'] loop
    execute format(
      'alter table public.%I
         add column field_versions jsonb not null default ''{}''::jsonb,
         add column deleted boolean not null default false,
         add column sync_seq bigint not null default nextval(''public.sync_seq'')',
      t);
    execute format('create index %I on public.%I (user_id, sync_seq)', t || '_user_sync_seq_idx', t);
    execute format(
      'create trigger touch_synced_row before update on public.%I
         for each row execute function public.touch_synced_row()',
      t);
  end loop;
end
$$;

-- Sync deletes with tombstones; physical deletes stay possible only for admins.
drop policy accounts_delete_own on public.accounts;
drop policy categories_delete_own on public.categories;
drop policy transactions_delete_own on public.transactions;
revoke delete on public.accounts, public.categories, public.transactions from authenticated;
