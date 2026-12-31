begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- two owners; the signup trigger seeds default categories for each
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '', now(), now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '', now(), now(), now());

select is((select count(*)::int from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 13,
  'new user gets default categories');
select is((select count(*)::int from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and slug = 'fees'), 1,
  'Fees & Charges category exists for the owner');

-- ============================================================ user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

insert into public.accounts (id, name, type, opening_balance_centavos) values
  ('a1000000-0000-0000-0000-000000000001', 'BDO', 'bank', 100000),
  ('a1000000-0000-0000-0000-000000000002', 'GCash', 'ewallet', 0),
  ('a1000000-0000-0000-0000-000000000003', 'Visa', 'credit_card', 0);

select is((select user_id from public.accounts where id = 'a1000000-0000-0000-0000-000000000001'),
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'user_id defaults to the caller');

-- account logo choice (institution): null = automatic, 'none', or a shipped logo id
select is((select institution from public.accounts where id = 'a1000000-0000-0000-0000-000000000001'), null,
  'institution defaults to null (automatic)');
update public.accounts set institution = 'bdo' where id = 'a1000000-0000-0000-0000-000000000001';
select is((select institution from public.accounts where id = 'a1000000-0000-0000-0000-000000000001'), 'bdo',
  'owner can pick a logo');
update public.accounts set institution = 'none' where id = 'a1000000-0000-0000-0000-000000000001';
select is((select institution from public.accounts where id = 'a1000000-0000-0000-0000-000000000001'), 'none',
  'owner can choose no logo');
select throws_ok($$ update public.accounts set institution = 'BDO Bank!' where id = 'a1000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a malformed logo id is rejected');

insert into public.transactions (id, account_id, category_id, kind, amount_centavos, occurred_on)
select 'c1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', id, 'income', 50000, '2026-11-02'
  from public.categories where name = 'Salary';
insert into public.transactions (id, account_id, category_id, kind, amount_centavos, occurred_on)
select 'c1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001', id, 'expense', 20000, '2026-11-03'
  from public.categories where name = 'Food';

-- balance = opening + income - expense
select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000001'),
  130000::bigint, 'balance = opening + income - expense');

-- transfer with fee: 100000 BDO -> GCash, fee 1000 on the source account
select lives_ok($$ select public.create_transfer(
  'd1000000-0000-0000-0000-000000000001',
  'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
  100000, '2026-11-04', 'cash in', 1000, 'c1000000-0000-0000-0000-0000000000f1') $$,
  'create_transfer with a fee succeeds');

select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000001'),
  29000::bigint, 'source balance drops by transfer + fee');
select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000002'),
  100000::bigint, 'destination balance rises by the transfer amount only');

select is((select spent_centavos from public.period_summary('2026-11-01', '2026-11-30')),
  21000::bigint, 'spent excludes the transfer but includes the fee (20000 + 1000)');
select is((select earned_centavos from public.period_summary('2026-11-01', '2026-11-30')),
  50000::bigint, 'earned excludes the transfer');
select is((select transfer_id from public.transactions where id = 'c1000000-0000-0000-0000-0000000000f1'),
  'd1000000-0000-0000-0000-000000000001'::uuid, 'fee expense is linked to its transfer');
select is((select c.slug from public.transactions t join public.categories c on c.id = t.category_id
            where t.id = 'c1000000-0000-0000-0000-0000000000f1'), 'fees', 'fee lands in Fees & Charges');

-- credit card can go negative: swipe 200000 on the card
insert into public.transactions (id, account_id, category_id, kind, amount_centavos, occurred_on)
select 'c1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000003', id, 'expense', 200000, '2026-11-05'
  from public.categories where name = 'Groceries';
select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000003'),
  -200000::bigint, 'credit card balance can go negative');
select lives_ok($$ select public.create_transfer(
  'd1000000-0000-0000-0000-000000000002',
  'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 200000) $$,
  'paying the card is a plain transfer');

-- soft delete removes a transaction from balances
update public.transactions set deleted_at = now() where id = 'c1000000-0000-0000-0000-000000000002';
select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000002'),
  100000::bigint, 'unrelated account unchanged by a soft delete');

-- deleting a transfer removes it and its fee together
select lives_ok($$ select public.delete_transfer('d1000000-0000-0000-0000-000000000001') $$,
  'delete_transfer succeeds');
select is((select balance_centavos from public.account_balances where account_id = 'a1000000-0000-0000-0000-000000000002'),
  0::bigint, 'destination balance returns to opening after the transfer is deleted');
select is((select count(*)::int from public.transactions
            where transfer_id = 'd1000000-0000-0000-0000-000000000001' and deleted_at is null),
  0, 'the linked fee expense is deleted with its transfer');

-- constraints
select throws_ok($$ insert into public.transactions (account_id, category_id, kind, amount_centavos)
  select 'a1000000-0000-0000-0000-000000000001', id, 'expense', 0 from public.categories where name = 'Food' $$,
  '23514', null, 'zero amount is rejected');
select throws_ok($$ insert into public.transactions (account_id, category_id, kind, amount_centavos)
  select 'a1000000-0000-0000-0000-000000000001', id, 'expense', 100 from public.categories where name = 'Salary' $$,
  '23514', null, 'expense cannot use an income category');
select throws_ok($$ select public.create_transfer(gen_random_uuid(),
  'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 100) $$,
  '23514', null, 'transfer to the same account is rejected');
select throws_ok($$ delete from public.accounts where id = 'a1000000-0000-0000-0000-000000000002' $$,
  '42501', null, 'hard delete is not permitted (soft deletes only)');

-- ============================================================ user B
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);

select is((select count(*)::int from public.accounts), 0, 'B sees none of A''s accounts');
select is((select count(*)::int from public.transactions), 0, 'B sees none of A''s transactions');
select is((select count(*)::int from public.transfers), 0, 'B sees none of A''s transfers');
select is((select count(*)::int from public.account_balances), 0, 'B sees none of A''s balances');
select is((select count(*)::int from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  'B cannot read A''s categories');

with u as (update public.accounts set name = 'hijacked' where id = 'a1000000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from u), 0, 'B cannot update A''s account');

select throws_ok($$ insert into public.accounts (user_id, name, type) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'cash') $$,
  '42501', null, 'B cannot insert a row owned by A');
select throws_ok($$ insert into public.transactions (account_id, category_id, kind, amount_centavos)
  select 'a1000000-0000-0000-0000-000000000001', id, 'expense', 100 from public.categories where name = 'Food' $$,
  '23503', null, 'B cannot point a transaction at A''s account');

-- ============================================================ anon
reset role;
set local role anon;
select throws_ok($$ select * from public.accounts $$, '42501', null, 'anon cannot read accounts');

select * from finish();
rollback;
