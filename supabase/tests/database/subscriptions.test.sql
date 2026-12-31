begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '', now(), now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '', now(), now(), now());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

insert into public.categories (id, name, kind, icon, position) values
  ('c1000000-0000-0000-0000-000000000001', 'Claude', 'expense', 'svc:claude', 20),
  ('c1000000-0000-0000-0000-000000000002', 'Charity', 'expense', 'hand-heart', 21),
  ('c1000000-0000-0000-0000-000000000003', 'Othr', 'expense', 'tag', 22);

-- a monthly Subscription with a due day, and a weekly Giving with a weekday
insert into public.budgets (id, category_id, period, cadence, type, sub_group, due_day) values
  ('b1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2026-11-01', 'monthly', 'subscription', 'subscription', 5),
  ('b1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', '2026-11-01', 'weekly', 'subscription', 'giving', 4);
select is((select count(*)::int from public.budgets where type = 'subscription'), 2, 'a monthly and a weekly Subscription can be created');

-- shape rules
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, sub_group)
     select id, '2026-11-01', 'monthly', 'spending', 'giving' from public.categories where name = 'Food' $$,
  '23514', null, 'a Spending limit cannot have a Group');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type)
     select id, '2026-11-01', 'monthly', 'subscription' from public.categories where name = 'Food' $$,
  '23514', null, 'a Subscription needs a Group');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, sub_group)
     select id, '2026-11-01', 'daily', 'subscription', 'subscription' from public.categories where name = 'Food' $$,
  '23514', null, 'a Subscription cannot be daily');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, sub_group, due_day)
     select id, '2026-11-01', 'weekly', 'subscription', 'subscription', 8 from public.categories where name = 'Food' $$,
  '23514', null, 'a weekly due day is a weekday from 1 to 7');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, sub_group, due_day)
     select id, '2026-11-01', 'monthly', 'subscription', 'subscription', 32 from public.categories where name = 'Food' $$,
  '23514', null, 'a monthly due day is a day of the month from 1 to 31');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, sub_group, rollover)
     select id, '2026-11-01', 'monthly', 'subscription', 'subscription', true from public.categories where name = 'Food' $$,
  '23514', null, 'a Subscription has no Rollover');
select throws_ok(
  $$ insert into public.budgets (category_id, period, cadence, type, due_day)
     select id, '2026-11-01', 'monthly', 'spending', 5 from public.categories where name = 'Food' $$,
  '23514', null, 'a Spending limit has no due day');

-- delete a Category: with transactions it must name a place to move them
insert into public.accounts (id, name, type) values ('a1000000-0000-0000-0000-000000000001', 'Cash', 'cash');
insert into public.transactions (account_id, category_id, kind, amount_centavos, occurred_on) values
  ('a1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'expense', 5000, '2026-11-10'),
  ('a1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'expense', 2500, '2026-11-11');

select throws_ok($$ select public.delete_category('c1000000-0000-0000-0000-000000000003') $$,
  '23514', null, 'a Category with Transactions needs a place to move them');
select throws_ok(
  $$ select public.delete_category('c1000000-0000-0000-0000-000000000003', (select id from public.categories where name = 'Salary')) $$,
  '23514', null, 'transactions cannot move to a Category of the other kind');
select throws_ok($$ select public.delete_category((select id from public.categories where slug = 'fees')) $$,
  '23514', null, 'Fees & Charges cannot be deleted');

select public.delete_category('c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.categories where id = 'c1000000-0000-0000-0000-000000000003' and deleted_at is null), 0,
  'the Category is gone');
select is((select sum(amount_centavos)::int from public.transactions where category_id = 'c1000000-0000-0000-0000-000000000001'), 7500,
  'its Transactions moved, none lost');

-- deleting a Category removes its Budgets, and the Category with none needs no target
select public.delete_category('c1000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.budgets where category_id = 'c1000000-0000-0000-0000-000000000002' and deleted_at is null), 0,
  'its Budgets were removed with it');

-- another user cannot delete mine
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select public.delete_category('c1000000-0000-0000-0000-000000000001') $$,
  'P0002', null, 'B cannot delete A''s Category');

-- anon cannot call it
reset role;
set local role anon;
select throws_ok($$ select public.delete_category(gen_random_uuid()) $$, '42501', null, 'anon cannot delete Categories');

select * from finish();
rollback;
