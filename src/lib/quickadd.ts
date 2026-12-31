import type { ActivityItem, Account, Category, CategoryKind } from '../data/types'

/**
 * Quick-add defaults:
 *  - account: last-used account (falls back to the first active account)
 *  - categories: most-used first (falls back to default order with no history)
 *  - date: today
 * Deterministic and explainable: derived only from the activity passed in.
 */

function newestFirst(a: ActivityItem, b: ActivityItem): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return 0
}

export function lastUsedAccountId(activity: ActivityItem[], accounts: Account[]): string | null {
  const active = new Set(accounts.filter((a) => !a.archived_at).map((a) => a.id))
  for (const item of [...activity].sort(newestFirst)) {
    const id = item.type === 'transaction' ? item.account_id : item.from_account_id
    if (active.has(id)) return id
  }
  return accounts.find((a) => !a.archived_at)?.id ?? null
}

/** Active categories of `kind`, most-used first; ties keep the original (default) order. */
export function rankCategories(categories: Category[], activity: ActivityItem[], kind: CategoryKind): Category[] {
  const counts = new Map<string, number>()
  for (const item of activity) {
    // A transfer fee is created by the app, not chosen by the user; it says nothing about habits.
    if (item.type === 'transaction' && item.transfer_id === null) {
      counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1)
    }
  }
  return categories
    .filter((c) => c.kind === kind && !c.archived_at)
    .map((c, index) => ({ c, index, n: counts.get(c.id) ?? 0 }))
    .sort((x, y) => y.n - x.n || x.index - y.index)
    .map((x) => x.c)
}
