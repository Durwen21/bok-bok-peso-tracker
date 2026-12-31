# Budgets have a cadence (daily, weekly, monthly); the Period stays a calendar month

A Budget keeps belonging to one Category in one Period, but it now has a **cadence**: daily, weekly or monthly. The amount is per **window** (today, the Monday-to-Sunday week, or the calendar month). Spending is checked against its own window, and the User is told in the app when a window's Budget is nearly used or passed. Built in v0.2.

## Decisions

- **Period stays one calendar month**. A Budget lives in a Period. Today and This week are windows inside it, not new Periods.
- **One cadence per Category per Period.** No Category has a daily and a monthly Budget at once. This keeps Allocation exact (no double counting).
- **Monthly equivalent for Allocation.** Daily: amount × days in the Period. Weekly: amount × days in the Period ÷ 7. Monthly: the amount. Each result is rounded half up to the centavo, in integer maths. Example: ₱200 a week in a 30-day Period is ₱857.14. Allocation sums these, so "unallocated" stays correct. The working is always shown.
- **A week can straddle two Periods.** The weekly window is always Monday to Sunday. Spending on the days in a Period counts toward that Period's weekly Budget; the part of the week in the other Period is checked by that Period's Budget. A Budget amount applies to the window, never prorated.
- **Rollover applies to monthly Budgets only.** Daily and weekly windows start fresh; unspent is not carried and overspend does not follow. The Rollover toggle is hidden for them.
- **Edits apply from today.** Amount changes are stored as dated amounts inside the Period: days before the edit keep the old amount, so a past day never changes from over to fine after the fact. A new Period starts as a copy of the last Period's Budgets (cadence and current amount) that the User can edit.
- **Notices are in-app only.** At 80% of a window and again past 100%, one notice per Budget per window, shown right after the save that crossed it, plus a status strip on Home and the Budget screen. No push notifications and no server job. Real push is Parking Lot. Wording is facts only ("₱60 left of today's Food", "₱40 over today's Food"); amber at 80%, plum past 100%, never red. The mascot does not react.
- **Suggested rows carry no amount.** Food (daily) and Transport (daily) appear as ready rows on the Budget screen. Nothing is enforced or announced until the User types an amount. The app never invents peso figures.

## Amended by ADR-0007

Required recurring payments are not consumable, so a Budget now has a Type. The "Other…" note below is withdrawn. Everything else here stands for Spending limits.

## Implementation notes (v0.2)

- **Period row.** `budget_periods` holds the expected income and marks a Period as started. Opening the current or a future Period that has no row copies the previous Period's Budgets once.
- **Past Periods are read-only** on the Budget screen, so a finished month never changes after the fact.
- **Monthly amounts** use the latest amount for the whole month. The dated-amount rule matters for daily and weekly Budgets, where each day uses the amount in force that day.
- **Changing the cadence** of a Budget replaces it with a new one at the amount typed, because a day's amount is not a week's.
- **A new Budget's first amount** applies from day 1 of the Period, so Allocation counts the whole month. Later edits apply from today.
- **"Seen" notices are remembered on the device** (local storage), so a notice may show once more on a second device. It is a courtesy, not data.
- **"Other…" is a Category, not a new kind of line.** Typing a name in Add budget creates an ordinary expense Category plus the Budget (monthly by default). A free-floating allocation line with no Category was considered and rejected: payments could not subtract from it.
- **A monthly Budget with Rollover** adds the carried amount to its limit. The bar's "of" figure includes it and a "Carried over" line explains it.

## Considered and rejected

- **Daily and weekly Budgets outside Allocation:** the User could promise more than expected income.
- **Several cadences on one Category:** more alerts, double counting in Allocation.
- **Rollover for daily and weekly:** a bad Tuesday follows the User all week; the "did I stay inside today" feel is lost.
- **Standing Budget with no history:** old days would be recomputed with today's amount, so history lies.
- **Real push notifications now:** needs a push subscription table, a server function and a scheduler; as large as the Budget screen itself.
