begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '', now(), now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '', now(), now(), now());

-- user B owns an account that must survive A's wipe
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
insert into public.accounts (id, name, type, opening_balance_centavos) values
  ('b1000000-0000-0000-0000-000000000001', 'B Cash', 'cash', 5000);

-- user A logs data, then clears it
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.accounts (id, name, type, opening_balance_centavos) values
  ('a1000000-0000-0000-0000-000000000001', 'BDO', 'bank', 100000);
insert into public.transactions (id, account_id, category_id, kind, amount_centavos, occurred_on)
select 'a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', c.id, 'expense', 15000, current_date
  from public.categories c where c.slug = 'fees';

-- v0.2: a Budget, its amount and the Period row must go too (they reference categories)
insert into public.budgets (id, category_id, period, cadence)
select 'a3000000-0000-0000-0000-000000000001', id, '2026-11-01', 'daily' from public.categories where slug = 'fees';
insert into public.budget_amounts (budget_id, effective_on, amount_centavos)
values ('a3000000-0000-0000-0000-000000000001', '2026-11-01', 30000);
insert into public.budget_periods (period, expected_income_centavos) values ('2026-11-01', 2000000);

select public.clear_all_data();

select is((select count(*)::int from public.accounts), 0, 'accounts are gone');
select is((select count(*)::int from public.transactions), 0, 'transactions are gone');
select is((select count(*)::int from public.categories), 13, 'default categories are back');
select is((select count(*)::int from public.budgets) + (select count(*)::int from public.budget_amounts), 0, 'budgets and their amounts are gone');
select is((select count(*)::int from public.budget_periods), 0, 'the Period rows are gone');

-- the API role still cannot hard-delete directly
select throws_ok($$ delete from public.accounts $$, '42501', null, 'direct hard delete stays forbidden');

-- another user's rows are untouched
reset role;
select is((select count(*)::int from public.accounts where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 1,
  'the other user keeps their account');

-- anon cannot call it
set local role anon;
select throws_ok($$ select public.clear_all_data() $$, '42501', null, 'anon cannot clear data');

select * from finish();
rollback;
