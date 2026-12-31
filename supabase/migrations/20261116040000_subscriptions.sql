-- Subscriptions vs Spending limits (ADR-0007) and deletable Categories.
-- Same rules as before: integer centavos, user_id on every row, RLS, client ids, soft deletes.

create type public.budget_type as enum ('spending', 'subscription');
create type public.subscription_group as enum ('subscription', 'giving');

alter table public.budgets
  add column type public.budget_type not null default 'spending',
  -- only a Subscription has a Group; "group" is a reserved word, so sub_group
  add column sub_group public.subscription_group,
  -- monthly: day of the month 1-31; weekly: ISO weekday 1 (Mon) to 7 (Sun). Optional.
  add column due_day smallint;

alter table public.budgets
  add constraint budgets_type_shape check (
    (type = 'spending' and sub_group is null and due_day is null)
    or (type = 'subscription' and sub_group is not null)
  ),
  -- a Subscription renews weekly or monthly; daily stays a Spending limit
  add constraint budgets_subscription_cadence check (type = 'spending' or cadence <> 'daily'),
  add constraint budgets_due_day_range check (
    due_day is null
    or (cadence = 'monthly' and due_day between 1 and 31)
    or (cadence = 'weekly' and due_day between 1 and 7)
  ),
  -- Rollover is for monthly Spending limits only
  add constraint budgets_rollover_spending check (not rollover or type = 'spending');

-- ---------------------------------------------------------------- delete a Category
-- Soft-deletes a Category, first moving its Transactions to another Category of the same kind
-- when it has any, and removing its Budgets (every Period). Categories the app itself refers to
-- (Fees & Charges, Other income) cannot be deleted.
create function public.delete_category(p_id uuid, p_move_to uuid default null) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cat public.categories;
  target public.categories;
  used integer;
begin
  select * into cat from public.categories where id = p_id and deleted_at is null;
  if not found then
    raise exception 'category not found' using errcode = 'no_data_found';
  end if;
  if cat.slug is not null then
    raise exception 'this category is used by the app and cannot be deleted' using errcode = 'check_violation';
  end if;

  select count(*) into used from public.transactions where category_id = p_id and deleted_at is null;
  if used > 0 then
    if p_move_to is null or p_move_to = p_id then
      raise exception 'choose a category to move % transactions to', used using errcode = 'check_violation';
    end if;
    select * into target from public.categories where id = p_move_to and deleted_at is null;
    if not found or target.kind <> cat.kind or target.archived_at is not null then
      raise exception 'the target must be an active category of the same kind' using errcode = 'check_violation';
    end if;
    update public.transactions set category_id = p_move_to where category_id = p_id and deleted_at is null;
  end if;

  update public.budget_amounts set deleted_at = now()
   where deleted_at is null and budget_id in (select id from public.budgets where category_id = p_id);
  update public.budgets set deleted_at = now() where category_id = p_id and deleted_at is null;
  update public.categories set deleted_at = now() where id = p_id;
end;
$$;
revoke all on function public.delete_category(uuid, uuid) from public, anon;
grant execute on function public.delete_category(uuid, uuid) to authenticated;
