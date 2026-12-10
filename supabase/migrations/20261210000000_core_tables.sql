-- Core ledger tables. Every row belongs to one user and is protected by RLS,
-- so the same policies hold for the BFF (which runs as `authenticated` with the
-- caller's JWT claims) and for any future direct client.
--
-- Ids are UUIDv7 generated on the device, so rows can be created offline.
-- Amounts are integers in minor units; dates of movements are calendar dates.

create table public.accounts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  type text not null check (type in ('CASH', 'BANK', 'CREDIT_CARD', 'BROKER', 'EXCHANGE', 'WALLET')),
  currency text not null check (currency in ('ARS', 'USD', 'USDT', 'BTC')),
  institution text check (char_length(institution) <= 100),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Target of composite foreign keys that keep references inside one tenant.
  unique (id, user_id)
);

create table public.categories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('EXPENSE', 'INCOME')),
  parent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (parent_id is distinct from id),
  foreign key (parent_id, user_id) references public.categories (id, user_id)
);

create table public.transactions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  kind text not null check (kind in ('EXPENSE', 'INCOME')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('ARS', 'USD', 'USDT', 'BTC')),
  occurred_on date not null,
  description text not null default '' check (char_length(description) <= 200),
  category_id uuid,
  source text not null default 'MANUAL' check (source in ('MANUAL', 'IMPORT')),
  voided boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);

create index transactions_user_occurred_on_idx on public.transactions (user_id, occurred_on desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_category_idx on public.transactions (category_id);
create index categories_parent_idx on public.categories (parent_id);

-- Row level security: a user only ever sees and writes their own rows.
-- `(select auth.uid())` is evaluated once per statement instead of once per row.
do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'categories', 'transactions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end
$$;
