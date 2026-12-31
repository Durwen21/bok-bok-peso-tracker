-- Optional bank / e-wallet logo choice for an Account.
--   null    = automatic: the app matches the logo from the Account's name and type
--   'none'  = the owner chose no logo
--   '<id>'  = a logo id the app ships (e.g. 'bdo', 'gcash'); the list lives in the app, so the
--             database only checks the shape and an unknown id simply falls back to automatic.
-- Additive and nullable: existing rows and older app builds keep working.
alter table public.accounts
  add column institution text
  check (institution is null or institution ~ '^[a-z0-9]{2,30}$');
