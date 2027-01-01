# Bok-Bok Peso Tracker

Bok-Bok is the avocado who keeps you company while you log your spending.

An expense and budget app for one person, in Philippine pesos. It works on a phone and a computer, and every peso can be traced back to an entry.

![The home screen with total balance, budgets and spending for a made-up person](docs/cover.jpg)

Screens: [home](docs/home.png), [dark mode](docs/home-dark.png), [budget](docs/budget.png), [subscriptions](docs/subscriptions.png), [phone](docs/phone.png). All the money in them is made up.

## Try it

Needs Node 22.18 or newer and [Docker Desktop](https://www.docker.com/products/docker-desktop/). No account and no API key.

```bash
npm install
npm run db:start   # a private database on your computer; the first run downloads it
npm run demo       # fills it with a made-up person's money
npm run dev        # http://127.0.0.1:5173
```

Sign in as `ana@demo.local` with the password `demo-password`. Then:

1. Add an expense. The balance, today's food budget and the chart all change.
2. Move money between two accounts. It isn't counted as spending; a transfer fee is.
3. Open **Subscriptions** and mark one paid. That logs an ordinary expense, so the account balance moves too.

`npm run db:stop` turns the database off.

## What it's careful about

| The problem | What the app does |
|---|---|
| Computers round decimals badly | Money is stored as whole centavos, never as a decimal |
| A saved balance can drift from its entries | The balance is never saved. It is worked out from the entries every time |
| Moving money looks like spending | A transfer is its own kind of record |
| A subscription isn't a limit you use up | It's set aside first, and shows paid or unpaid instead of "left" |
| Someone else's account | The database itself refuses to show one person's rows to another, whatever the app asks for |

The reasons behind each choice, and what was rejected, are in [docs/adr](docs/adr).

## Checks

| Command | What it checks |
|---|---|
| `npm test` | 220 tests: money, dates, budgets and subscriptions |
| `npm run test:db` | 74 tests inside the database: access rules, balances, transfers, deletes |
| `npm run e2e` | 134 checks in a real browser at phone and desktop size, against the local database |

`npm run e2e` needs a browser once: `npx playwright-core install chromium`.

These found two bugs while this version was being prepared. Marking a weekly payment around the edge of a month could count it in the wrong week. And on phones the "Expense saved" message covered the Add menu for four seconds, so a second expense had to wait. Both are fixed, and each has a test.

## Put it online

1. Create a [Supabase](https://supabase.com) project. Under **Authentication**, turn off new sign-ups and set the minimum password length to 10.
2. Run `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
3. Add yourself under **Authentication → Users**.
4. Host the site anywhere that serves a Vite build. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put a secret or service-role key in a `VITE_` variable: those are public.

`npm run test:live` then signs in to your own copy and checks every balance against the raw entries. It only reads, unless you allow one write test. The settings are in [.env.example](.env.example).

## What it can't do

- It's for one person. There is no sharing and no household view.
- Pesos only.
- It opens without a connection, but it can't save an entry until you're back online.
- It doesn't connect to banks or e-wallets. You type each entry.
- Accounts show initials, not bank logos, because the logos belong to the banks. Subscription logos come from [Simple Icons](https://simpleicons.org) and [Lobe Icons](https://github.com/lobehub/lobe-icons); the brands belong to their owners, and none of them is connected with this project.

Built with: <a href="https://claude.com/claude-code"><img src="docs/logos/claude.png" height="24" align="middle" alt="Claude Code" title="Claude Code"></a><br>
Tested with: <a href="https://playwright.dev"><img src="docs/logos/playwright.png" height="24" align="middle" alt="Playwright" title="Playwright"></a> <a href="https://vitest.dev"><img src="docs/logos/vitest.png" height="24" align="middle" alt="Vitest" title="Vitest"></a>

MIT licence.
