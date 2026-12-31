# Budgets have a Type: Spending limit or Subscription

ADR-0006 treated every Budget as consumable: a limit that is used up, with "left" and over-budget Notices. That is wrong for required, recurring payments such as Claude, Netflix or a monthly donation. Those are already committed; there is nothing "left" of them. A Budget now has a **Type**: **Spending limit** (consumable) or **Subscription** (required and permanent). Subscriptions get their own page. Built in v0.2.

## Decisions

- **Two Types, chosen per Budget.** The Add/Edit sheet has Type: Spending limit | Subscription. Food and Transport suggestions are Spending limits. Giving and anything added from the Subscriptions page are Subscriptions. Existing Budgets stay Spending limits. A Budget can be switched; switching to Subscription requires a weekly or monthly cadence.
- **A Subscription is a Budget, not a new table of rules.** It is still one expense Category per Period with dated amounts (ADR-0006). It adds: `type`, `group` (*subscription* or *giving*), and an optional `due_day` (day of month for monthly, 1-7 weekday for weekly).
- **Cadence for Subscriptions is weekly or monthly.** No daily and no Rollover. Daily and Rollover stay Spending-limit-only.
- **Paid is derived, never stored.** Paid = expenses on the Category inside the Window sum to at least the amount. Below: *Partly paid* (the remainder shown). None: *Unpaid*. More: *Paid*, with no "over" alarm. This keeps balances exact and the status explainable.
- **Mark paid logs an ordinary expense.** A small sheet with amount (prefilled with what is still to pay, editable), account (last used) and date (today). It creates a normal Transaction on the Subscription's Category. Nothing is ever created automatically, in keeping with "suggest, never auto-create".
- **Weekly Subscription maths.** With a due weekday, the monthly figure is the amount times the number of those weekdays inside the Period (₱200 every Thursday in November 2026 = 4 × ₱200 = ₱800). With no weekday it is amount × days ÷ 7, as before. The Allocation working says which rule applied.
- **A weekly payment belongs to the Period holding its due date.** A week that straddles two Periods counts toward the one containing the due weekday. With no due weekday the week is clipped to the Period, as in ADR-0006.
- **Allocation order.** Expected income, then Subscriptions (committed, with a quiet "still to pay ₱X"), then Spending limits, leaving Unallocated.
- **Notices.** Subscriptions raise none. Home gets a "Due soon" list of unpaid Subscriptions due within 3 days, due today or past due, in plain facts, amber when soon and plum when past due, never red, never the mascot. No toasts, no push.
- **Weekly tracking.** The Subscriptions page shows this week's status and a month tally ("Paid 2 of 4 this month"). Mark paid acts on the current window. Missed weeks are counted as facts, with no scolding.
- **Subscriptions page tracks, Budget page inputs.** The Subscriptions page (phone bar "Subs", desktop sidebar "Subscriptions") shows status and Mark paid. The Budget page lists Subscriptions only as input rows (amount, cadence, due day) with no status. The Subscriptions page's "Add subscription" button opens the Budget form with Type preset.
- **Giving is "Done", never "Paid".** A donation is not a bill, so it reads Not done / Partly done / Done and the action is "Mark done"; services keep Paid / Unpaid / Mark paid. The status logic is the same; only the words differ (`wordsFor` in `lib/subscriptions.ts`). Wording shown for both groups together is neutral: "This month", "still to go", "All done".
- **Groups and naming.** Group *Subscription* holds services; Group *Giving* holds regular donations and support ("Add giving" offers four to start with). The page shows two lists, each with its own total. "Fixed payment", "commitment" and "recurring payment" were rejected as names (the last collides with the parked recurring-transactions feature).
- **Logos.** Services show a brand logo: files in `public/images/services/`, name matching ("Netflix" picks Netflix), and a picker. A service with no logo gets a generic icon. Giving uses the existing outline icons. The logo is stored in the Category's `icon` as `svc:<id>`, so quick-add tiles show it too. Source: Simple Icons (CC0 SVGs) vendored into the repo; trademarks stay with their owners and the logos only label the owner's own subscriptions.
- **Category delete.** Categories can be deleted from Settings. A Category with Transactions asks which Category of the same kind to move them to, then is removed along with its Budgets. Fees & Charges and Other income (used by the app) cannot be deleted. The "Other… (type a name)" choice in the Budget form is removed: a new Subscription is named in its own form, which creates the Category. The default "Other" Category is removable like any other.

## Implementation notes (v0.2)

- **Weekly with no due weekday** tracks one payment per Monday in the Period (a week belongs to the Period holding its Monday), shows no due date, and still counts amount × days ÷ 7 for the plan. With a weekday it tracks and counts the real dates.
- **A weekly payment's window is its full Monday-to-Sunday week**, even where that reaches into the next month, so a Sunday payment counts for that week. The Subscriptions data therefore reads expenses from 6 days before to 6 days after the Period.
- **The current payment** is the one whose week holds today. Before the first due date it is the first, after the last it is the last. Earlier unpaid weeks appear only in the month tally, not in Due soon.
- **Logos** are 42 SVGs in `public/images/services/` (Simple Icons for most brands; Lobe Icons, MIT, for OpenAI, Codex, Claude, Gemini and Copilot, which Simple Icons no longer carries). Disney+, Prime Video and Canva have no usable source and show the generic icon. `scripts/vendor-service-logos.mjs` rebuilds them; the app needs neither package at runtime.
- **Switching a Budget's type or cadence** replaces it with a new one at the typed amount.
- **Notices** skip Subscriptions in code (`notices.ts`).

## What this changes in ADR-0006

The "Other…" note is withdrawn. Everything else in ADR-0006 stands for Spending limits.

## Considered and rejected

- **Auto-logging the payment on its due date:** creates Transactions the User did not enter; a wrong date or a cancelled subscription corrupts balances. It is the recurring-transactions feature, parked for v0.4.
- **Reserved but never logged:** the payment would not move the account balance or appear in History.
- **Explicit link from each payment to its Budget:** a normal quick-add entry for Claude would not count, and it needs a schema change.
- **Fixed by Category rather than by Budget:** a Category such as Bills can hold both kinds.
- **Wedge Subscriptions into the cadence sections:** mixes permanent and consumable rows in one list, which is what felt wrong.
