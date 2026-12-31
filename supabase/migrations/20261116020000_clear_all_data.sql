-- Settings > "Clear all data" (ADR-0005).
-- Everything else in the API is soft-delete only (ADR-0002) and the API role has no DELETE grant.
-- This is the single deliberate exception: one atomic function that hard-deletes the CALLER's own
-- rows and puts the default categories back. It can never touch another user's rows (auth.uid()).
create function public.clear_all_data() returns void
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

  -- children first: transactions reference transfers, accounts and categories
  delete from public.transactions where user_id = uid;
  delete from public.transfers where user_id = uid;
  delete from public.accounts where user_id = uid;
  delete from public.categories where user_id = uid;

  perform public.seed_default_categories(uid);
end;
$$;
revoke all on function public.clear_all_data() from public, anon;
grant execute on function public.clear_all_data() to authenticated;
