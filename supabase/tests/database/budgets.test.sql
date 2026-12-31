begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '', now(), now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '', now(), now(), now());

-- user A sets up a Budget on Food and spends from two accounts, plus a transfer fee and some income
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

insert into public.accounts (id, name, type, opening_balance_centavos) values
  ('a1000000-0000-0000-0000-000000000001', 'Cash', 'cash', 100000),
  ('a1000000-0000-0000-0000-000000000002', 'GCash', 'ewallet', 100000);

insert into public.budgets (id, category_id, period, cadence)
select 'a3000000-0000-0000-0000-000000000001', id, '2026-11-01', 'daily' from public.categories where name = 'Food';

insert into public.budget_amounts (id, budget_id, effective_on, amount_centavos) values
  ('a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', '2026-11-01', 30000);

select is((select count(*)::int from public.budget_amounts), 1, 'A can create a Budget and an amount');

-- one live Budget per Category per Period
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence)
     select id, '2026-11-01', 'weekly' from public.categories where name = 'Food' $$,
  '23505', null, 'a Category has at most one Budget per Period');

-- Rollover is monthly only
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, rollover)
     select id, '2026-11-01', 'daily', true from public.categories where name = 'Transport' $$,
  '23514', null, 'Rollover is allowed on monthly Budgets only');

-- a Period is the first of a month
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence)
     select id, '2026-11-15', 'monthly' from public.categories where name = 'Transport' $$,
  '23514', null, 'a Budget Period must be the first of a month');

-- income categories cannot be budgeted
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence)
     select id, '2026-11-01', 'monthly' from public.categories where name = 'Salary' $$,
  '23514', null, 'a Budget needs an expense Category');

-- amounts must be above zero
select throws_ok(
  $$ insert into public.budget_amounts (budget_id, effective_on, amount_centavos)
     values ('a3000000-0000-0000-0000-000000000001', '2026-11-12', 0) $$,
  '23514', null, 'an amount must be above zero');

-- an edit on the 12th is a second row; the 1st-11th keep the first
insert into public.budget_amounts (budget_id, effective_on, amount_centavos)
values ('a3000000-0000-0000-0000-000000000001', '2026-11-12', 25000);
select is((select count(*)::int from public.budget_amounts where budget_id = 'a3000000-0000-0000-0000-000000000001'), 2,
  'an amount edit adds a dated row');
select throws_ok(
  $$ insert into public.budget_amounts (budget_id, effective_on, amount_centavos)
     values ('a3000000-0000-0000-0000-000000000001', '2026-11-12', 20000) $$,
  '23505', null, 'one amount per Budget per day');

-- spend per Category: expenses only, Transfers excluded, a Transfer fee counts, income ignored
insert into public.transactions (account_id, category_id, kind, amount_centavos, occurred_on)
select 'a1000000-0000-0000-0000-000000000001', id, 'expense', 12000, '2026-11-18' from public.categories where name = 'Food';
insert into public.transactions (account_id, category_id, kind, amount_centavos, occurred_on)
select 'a1000000-0000-0000-0000-000000000002', id, 'expense', 8000, '2026-11-18' from public.categories where name = 'Food';
insert into public.transactions (account_id, category_id, kind, amount_centavos, occurred_on)
select 'a1000000-0000-0000-0000-000000000001', id, 'expense', 5000, '2026-11-19' from public.categories where name = 'Food';
insert into public.transactions (account_id, category_id, kind, amount_centavos, occurred_on)
select 'a1000000-0000-0000-0000-000000000001', id, 'income', 99900, '2026-11-18' from public.categories where name = 'Salary';
select public.create_transfer('a5000000-0000-0000-0000-000000000001',
  'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 20000, '2026-11-18', null, 1500);

select is((select spent_centavos from public.spent_by_category('2026-11-18', '2026-11-18')
            where category_id = (select id from public.categories where name = 'Food')), 20000::bigint,
  'both accounts count toward the same Category on the same day');
select is((select spent_centavos from public.spent_by_category('2026-11-01', '2026-11-30')
            where category_id = (select id from public.categories where name = 'Food')), 25000::bigint,
  'a wider range adds every day');
select is((select count(*)::int from public.spent_by_category('2026-11-01', '2026-11-30')
            where category_id = (select id from public.categories where name = 'Salary')), 0,
  'income is never spending');
select is((select spent_centavos from public.spent_by_category('2026-11-01', '2026-11-30')
            where category_id = (select id from public.categories where slug = 'fees')), 1500::bigint,
  'a Transfer fee counts under Fees & Charges and the Transfer itself does not');

-- user B sees none of it
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.budgets), 0, 'B cannot read A''s Budgets');
update public.budgets set cadence = 'weekly';
update public.budget_amounts set amount_centavos = 1;
select throws_ok($$ delete from public.budgets $$, '42501', null, 'Budgets cannot be hard-deleted');

reset role;
select is((select cadence::text from public.budgets where id = 'a3000000-0000-0000-0000-000000000001'), 'daily',
  'B cannot change A''s Budgets');
select is((select min(amount_centavos) from public.budget_amounts where budget_id = 'a3000000-0000-0000-0000-000000000001'), 25000::bigint,
  'B cannot change A''s amounts');

select * from finish();
rollback;
