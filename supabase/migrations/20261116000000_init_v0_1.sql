-- Bok-Bok Peso Tracker v0.1 schema.
-- Rules (ADR-0001, ADR-0002):
--   * money is integer centavos, never floats
--   * every row has an owner (user_id) and RLS on every table
--   * client-generated UUID ids, updated_at on every row, soft deletes (deleted_at)
--   * account balance is derived (opening + transactions + transfers), never stored
--   * transfers are not income or expense

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- types
create type public.account_type as enum ('cash', 'ewallet', 'bank', 'credit_card');
create type public.category_kind as enum ('expense', 'income');
create type public.transaction_kind as enum ('expense', 'income');

-- ---------------------------------------------------------------- helpers
create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- accounts
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type public.account_type not null,
  opening_balance_centavos bigint not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

-- ---------------------------------------------------------------- categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind public.category_kind not null,
  icon text not null default 'tag',
  -- display order; defaults are seeded 1..n, new categories go last
  position integer not null default 0,
  -- stable key for categories the app itself refers to (e.g. 'fees')
  slug text check (slug is null or slug ~ '^[a-z][a-z0-9_]*$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index categories_user_slug_key
  on public.categories (user_id, slug) where slug is not null and deleted_at is null;

-- ---------------------------------------------------------------- transfers
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount_centavos bigint not null check (amount_centavos > 0),
  occurred_on date not null default current_date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check (from_account_id <> to_account_id),
  foreign key (from_account_id, user_id) references public.accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.accounts (id, user_id)
);

-- ---------------------------------------------------------------- transactions
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  category_id uuid not null,
  kind public.transaction_kind not null,
  amount_centavos bigint not null check (amount_centavos > 0),
  occurred_on date not null default current_date,
  note text,
  -- set only on the fee expense created alongside a transfer
  transfer_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (transfer_id, user_id) references public.transfers (id, user_id)
);
create index transactions_user_date_idx
  on public.transactions (user_id, occurred_on desc) where deleted_at is null;
create index transactions_account_idx on public.transactions (account_id) where deleted_at is null;
create index transactions_category_idx on public.transactions (category_id) where deleted_at is null;
create index transfers_from_idx on public.transfers (from_account_id) where deleted_at is null;
create index transfers_to_idx on public.transfers (to_account_id) where deleted_at is null;

-- a transaction's category kind must match its own kind
create function public.check_transaction_category_kind() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cat_kind public.category_kind;
begin
  select kind into cat_kind from public.categories
   where id = new.category_id and user_id = new.user_id;
  if cat_kind::text <> new.kind::text then
    raise exception 'category kind (%) does not match transaction kind (%)', cat_kind, new.kind
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger transactions_category_kind
  before insert or update of category_id, kind on public.transactions
  for each row execute function public.check_transaction_category_kind();

-- updated_at on every table
create trigger accounts_touch before update on public.accounts
  for each row execute function public.touch_updated_at();
create trigger categories_touch before update on public.categories
  for each row execute function public.touch_updated_at();
create trigger transfers_touch before update on public.transfers
  for each row execute function public.touch_updated_at();
create trigger transactions_touch before update on public.transactions
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- row level security
-- Deletes are soft (ADR-0002), so there is intentionally NO delete policy:
-- the API role cannot hard-delete rows.
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transfers enable row level security;
alter table public.transactions enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'categories', 'transfers', 'transactions'] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update_own', t);
  end loop;
end;
$$;

-- Supabase grants broad default privileges; strip them, then grant only what the app needs.
-- anon gets nothing; authenticated can read/insert/update but never hard-delete.
revoke all on public.accounts, public.categories, public.transfers, public.transactions from anon, authenticated;
grant select, insert, update on public.accounts, public.categories, public.transfers, public.transactions to authenticated;

-- ---------------------------------------------------------------- derived balances
-- Account balance = opening balance + income - expense + transfers in - transfers out.
-- security_invoker so the caller's RLS applies to the underlying tables.
create view public.account_balances
with (security_invoker = true) as
select
  a.id as account_id,
  a.user_id,
  (
    a.opening_balance_centavos
    + coalesce((select sum(case when t.kind = 'income' then t.amount_centavos else -t.amount_centavos end)
                  from public.transactions t
                 where t.account_id = a.id and t.deleted_at is null), 0)
    + coalesce((select sum(x.amount_centavos) from public.transfers x
                 where x.to_account_id = a.id and x.deleted_at is null), 0)
    - coalesce((select sum(x.amount_centavos) from public.transfers x
                 where x.from_account_id = a.id and x.deleted_at is null), 0)
  )::bigint as balance_centavos
from public.accounts a
where a.deleted_at is null;

revoke all on public.account_balances from anon, authenticated;
grant select on public.account_balances to authenticated;

-- Spent / earned for a date range. Transfers are excluded by construction
-- (they are not rows in transactions); a transfer fee IS an expense and counts.
create function public.period_summary(p_from date, p_to date)
returns table (spent_centavos bigint, earned_centavos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(amount_centavos) filter (where kind = 'expense'), 0)::bigint,
    coalesce(sum(amount_centavos) filter (where kind = 'income'), 0)::bigint
  from public.transactions
  where deleted_at is null
    and occurred_on >= p_from
    and occurred_on <= p_to;
$$;
revoke all on function public.period_summary(date, date) from public, anon;
grant execute on function public.period_summary(date, date) to authenticated;

-- ---------------------------------------------------------------- transfer + optional fee (atomic)
create function public.create_transfer(
  p_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount_centavos bigint,
  p_occurred_on date default current_date,
  p_note text default null,
  p_fee_centavos bigint default 0,
  p_fee_id uuid default gen_random_uuid()
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  fees_category uuid;
begin
  if p_fee_centavos < 0 then
    raise exception 'fee must not be negative' using errcode = 'check_violation';
  end if;

  insert into public.transfers (id, from_account_id, to_account_id, amount_centavos, occurred_on, note)
  values (p_id, p_from_account_id, p_to_account_id, p_amount_centavos, p_occurred_on, p_note);

  if p_fee_centavos > 0 then
    select id into fees_category
      from public.categories
     where slug = 'fees' and deleted_at is null
     limit 1;
    if fees_category is null then
      raise exception 'Fees & Charges category not found' using errcode = 'no_data_found';
    end if;
    -- the fee is an ordinary expense, charged to the source account, linked to the transfer
    insert into public.transactions
      (id, account_id, category_id, kind, amount_centavos, occurred_on, note, transfer_id)
    values
      (p_fee_id, p_from_account_id, fees_category, 'expense', p_fee_centavos, p_occurred_on,
       'Transfer fee', p_id);
  end if;

  return p_id;
end;
$$;
revoke all on function public.create_transfer(uuid, uuid, uuid, bigint, date, text, bigint, uuid) from public, anon;
grant execute on function public.create_transfer(uuid, uuid, uuid, bigint, date, text, bigint, uuid) to authenticated;

-- Soft-delete a transfer together with its linked fee expense, atomically.
create function public.delete_transfer(p_id uuid) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.transactions set deleted_at = now() where transfer_id = p_id and deleted_at is null;
  update public.transfers set deleted_at = now() where id = p_id and deleted_at is null;
end;
$$;
revoke all on function public.delete_transfer(uuid) from public, anon;
grant execute on function public.delete_transfer(uuid) to authenticated;

-- ---------------------------------------------------------------- default categories
create function public.seed_default_categories(p_user_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (user_id, name, kind, icon, slug, position)
  values
    (p_user_id, 'Food',            'expense', 'utensils',        null,           1),
    (p_user_id, 'Groceries',       'expense', 'shopping-basket', null,           2),
    (p_user_id, 'Transport',       'expense', 'bus',             null,           3),
    (p_user_id, 'Bills',           'expense', 'receipt',         null,           4),
    (p_user_id, 'Health',          'expense', 'heart-pulse',     null,           5),
    (p_user_id, 'Shopping',        'expense', 'shopping-bag',    null,           6),
    (p_user_id, 'Entertainment',   'expense', 'film',            null,           7),
    (p_user_id, 'Education',       'expense', 'graduation-cap',  null,           8),
    (p_user_id, 'Fees & Charges',  'expense', 'landmark',        'fees',         9),
    (p_user_id, 'Other',           'expense', 'ellipsis',        null,          10),
    (p_user_id, 'Salary',          'income',  'briefcase',       null,          11),
    (p_user_id, 'Freelance',       'income',  'laptop',          null,          12),
    (p_user_id, 'Other income',    'income',  'coins',           'other_income',13);
$$;
revoke all on function public.seed_default_categories(uuid) from public, anon, authenticated;

create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_categories(new.id);
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
