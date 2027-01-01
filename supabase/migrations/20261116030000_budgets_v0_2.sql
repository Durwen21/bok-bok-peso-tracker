-- Bok-Bok Peso Tracker v0.2: Budgets with a cadence (ADR-0006).
-- Same rules as v0.1: integer centavos, user_id on every row, RLS on every table,
-- client-generated ids, updated_at, soft deletes (no DELETE grant).

create type public.budget_cadence as enum ('daily', 'weekly', 'monthly');

-- ---------------------------------------------------------------- budget_periods
-- One row per Period (calendar month) the User has set up. It holds the expected income and also
-- marks the Period as started, so a Period is copied from the previous one only once.
create table public.budget_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  expected_income_centavos bigint check (expected_income_centavos is null or expected_income_centavos >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index budget_periods_user_period_key
  on public.budget_periods (user_id, period) where deleted_at is null;

-- ---------------------------------------------------------------- budgets
-- At most one live Budget per Category per Period (one cadence per Category, ADR-0006).
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid not null,
  period date not null check (period = date_trunc('month', period)::date),
  cadence public.budget_cadence not null,
  -- Rollover applies to monthly Budgets only
  rollover boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check (not rollover or cadence = 'monthly'),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);
create unique index budgets_user_category_period_key
  on public.budgets (user_id, category_id, period) where deleted_at is null;
create index budgets_user_period_idx on public.budgets (user_id, period) where deleted_at is null;

-- ---------------------------------------------------------------- budget_amounts
-- An amount applies from effective_on until a later row replaces it, so editing on the 12th
-- leaves days 1-11 at the old amount. A Budget with no rows is a suggested row with no amount yet.
create table public.budget_amounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  budget_id uuid not null,
  effective_on date not null,
  amount_centavos bigint not null check (amount_centavos > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (budget_id, user_id) references public.budgets (id, user_id)
);
create unique index budget_amounts_budget_day_key
  on public.budget_amounts (budget_id, effective_on) where deleted_at is null;

-- a Budget can only be set on an expense Category
create function public.check_budget_category_kind() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cat_kind public.category_kind;
begin
  select kind into cat_kind from public.categories
   where id = new.category_id and user_id = new.user_id;
  if cat_kind is distinct from 'expense' then
    raise exception 'a budget needs an expense category' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger budgets_category_kind
  before insert or update of category_id on public.budgets
  for each row execute function public.check_budget_category_kind();

create trigger budget_periods_touch before update on public.budget_periods
  for each row execute function public.touch_updated_at();
create trigger budgets_touch before update on public.budgets
  for each row execute function public.touch_updated_at();
create trigger budget_amounts_touch before update on public.budget_amounts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- row level security
alter table public.budget_periods enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_amounts enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['budget_periods', 'budgets', 'budget_amounts'] loop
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

revoke all on public.budget_periods, public.budgets, public.budget_amounts from anon, authenticated;
grant select, insert, update on public.budget_periods, public.budgets, public.budget_amounts to authenticated;

-- ---------------------------------------------------------------- spend per Category
-- Expense totals per Category over a date range. Transfers are not Transactions, so they are excluded
-- by construction; a Transfer fee IS an expense and counts. Income never counts.
create function public.spent_by_category(p_from date, p_to date)
returns table (category_id uuid, spent_centavos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.category_id, sum(t.amount_centavos)::bigint
    from public.transactions t
   where t.deleted_at is null
     and t.kind = 'expense'
     and t.occurred_on >= p_from
     and t.occurred_on <= p_to
   group by t.category_id;
$$;
revoke all on function public.spent_by_category(date, date) from public, anon;
grant execute on function public.spent_by_category(date, date) to authenticated;

-- ---------------------------------------------------------------- clear all data (ADR-0005)
-- Budgets reference categories, so they go first.
create or replace function public.clear_all_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  delete from public.budget_amounts where user_id = uid;
  delete from public.budgets where user_id = uid;
  delete from public.budget_periods where user_id = uid;
  delete from public.transactions where user_id = uid;
  delete from public.transfers where user_id = uid;
  delete from public.accounts where user_id = uid;
  delete from public.categories where user_id = uid;

  perform public.seed_default_categories(uid);
end;
$$;
revoke all on function public.clear_all_data() from public, anon;
grant execute on function public.clear_all_data() to authenticated;
