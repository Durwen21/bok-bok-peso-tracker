import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { buildBoard, asOfFor, paymentRange, windowsFor } from '@/lib/budgetBoard'
import { monthOf } from '@/lib/dates'
import * as api from './api'
import type { ActivityFilters } from './api'
import type { Category } from './types'

export const keys = {
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  activity: ['activity'] as const,
  summary: ['summary'] as const,
  range: ['range'] as const,
  budgets: ['budgets'] as const,
  spent: ['spent'] as const,
}

export function useAccounts() {
  return useQuery({ queryKey: keys.accounts, queryFn: api.fetchAccounts })
}

export function useCategories() {
  return useQuery({ queryKey: keys.categories, queryFn: api.fetchCategories })
}

export function useActivity(filters: ActivityFilters = {}) {
  const categories = useCategories()
  return useQuery({
    queryKey: [...keys.activity, filters, categories.data?.length ?? 0],
    queryFn: () => api.fetchActivity(filters, categories.data ?? []),
    enabled: categories.isSuccess,
    placeholderData: (prev) => prev,
  })
}

/** Spent / earned over any date range (Home switches between day, week and month). Transfers excluded server-side. */
export function useRangeSummary(range: { from: string; to: string }) {
  return useQuery({
    queryKey: [...keys.summary, range.from, range.to],
    queryFn: () => api.fetchPeriodSummary(range.from, range.to),
  })
}

/** Transactions between two dates, for the Home charts and the History calendar. */
export function useRangeTransactions(from: string, to: string) {
  return useQuery({
    queryKey: [...keys.range, from, to],
    queryFn: () => api.fetchTransactionsInRange(from, to),
    placeholderData: (prev) => prev,
  })
}

/** Anything that changes money invalidates balances, lists and totals together. */
function useInvalidateMoney() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.accounts }),
      qc.invalidateQueries({ queryKey: keys.activity }),
      qc.invalidateQueries({ queryKey: keys.summary }),
      qc.invalidateQueries({ queryKey: keys.range }),
      // Spending in a Category updates its Budget straight away.
      qc.invalidateQueries({ queryKey: keys.spent }),
    ])
}

export function useCreateTransaction() {
  const invalidate = useInvalidateMoney()
  return useMutation({ mutationFn: api.createTransaction, onSuccess: invalidate })
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateMoney()
  return useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof api.updateTransaction>[1] }) =>
      api.updateTransaction(v.id, v.patch),
    onSuccess: invalidate,
  })
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateMoney()
  return useMutation({ mutationFn: api.deleteTransaction, onSuccess: invalidate })
}

export function useCreateTransfer() {
  const invalidate = useInvalidateMoney()
  return useMutation({ mutationFn: api.createTransfer, onSuccess: invalidate })
}

export function useDeleteTransfer() {
  const invalidate = useInvalidateMoney()
  return useMutation({ mutationFn: api.deleteTransfer, onSuccess: invalidate })
}

export function useCreateAccount() {
  const invalidate = useInvalidateMoney()
  return useMutation({ mutationFn: api.createAccount, onSuccess: invalidate })
}

export function useUpdateAccount() {
  const invalidate = useInvalidateMoney()
  return useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof api.updateAccount>[1] }) => api.updateAccount(v.id, v.patch),
    onSuccess: invalidate,
  })
}

export function useCreateCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.createCategory,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.categories }),
  })
}

export function useUpdateCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof api.updateCategory>[1] }) => api.updateCategory(v.id, v.patch),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.categories })
      await qc.invalidateQueries({ queryKey: keys.activity })
    },
  })
}

/* ------------------------------------------------------------------ budgets (v0.2, ADR-0006) */
/** Expense totals per Category over one Window. */
function useSpentWindow(span: { from: string; to: string }) {
  return useQuery({
    queryKey: [...keys.spent, span.from, span.to],
    queryFn: () => api.fetchSpentByCategory(span.from, span.to),
  })
}

export function useBudgetBoard(periodStart: string) {
  const categoriesQ = useCategories()
  const period = useMemo(() => monthOf(periodStart), [periodStart])
  const asOf = asOfFor(period)
  const wins = windowsFor(period, asOf)

  const planQ = useQuery({ queryKey: [...keys.budgets, periodStart], queryFn: () => api.fetchBudgetPlan(periodStart) })
  const daily = useSpentWindow(wins.daily)
  const weekly = useSpentWindow(wins.weekly)
  const monthly = useSpentWindow(wins.monthly)

  // Subscription status reads the expenses around the Period (a week holding a due date can reach into the next month).
  const payRange = paymentRange(period)
  const paymentsQ = useRangeTransactions(payRange.from, payRange.to)

  const needsHistory = planQ.data?.budgets.some((b) => b.cadence === 'monthly' && b.rollover) ?? false
  const historyQ = useQuery({
    queryKey: [...keys.spent, 'history', periodStart],
    queryFn: () => api.fetchRolloverHistory(periodStart),
    enabled: needsHistory,
  })

  const ready = categoriesQ.isSuccess && planQ.isSuccess && daily.isSuccess && weekly.isSuccess && monthly.isSuccess && paymentsQ.isSuccess && (!needsHistory || historyQ.isSuccess)
  const board = useMemo(
    () =>
      ready
        ? buildBoard({
            budgets: planQ.data!.budgets,
            categories: categoriesQ.data!,
            period,
            asOf,
            expectedIncome: planQ.data!.periodRow?.expected_income_centavos ?? null,
            spent: { daily: daily.data!, weekly: weekly.data!, monthly: monthly.data! },
            history: historyQ.data ?? new Map(),
            payments: paymentsQ.data,
          })
        : null,
    [ready, planQ.data, categoriesQ.data, daily.data, weekly.data, monthly.data, paymentsQ.data, historyQ.data, period, asOf],
  )
  const isError = planQ.isError || daily.isError || weekly.isError || monthly.isError || paymentsQ.isError || historyQ.isError || categoriesQ.isError
  const refetch = () => {
    void planQ.refetch(); void daily.refetch(); void weekly.refetch(); void monthly.refetch(); void paymentsQ.refetch(); void categoriesQ.refetch()
    if (needsHistory) void historyQ.refetch()
  }
  return { board, period, asOf, plan: planQ.data ?? null, isLoading: !ready && !isError, isError, refetch }
}

function useInvalidateBudgets() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.budgets }),
      qc.invalidateQueries({ queryKey: keys.spent }),
    ])
}

export function useCreateBudget() {
  const invalidate = useInvalidateBudgets()
  return useMutation({ mutationFn: api.createBudget, onSuccess: invalidate })
}

export function useUpdateBudget() {
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof api.updateBudget>[1] }) => api.updateBudget(v.id, v.patch),
    onSuccess: invalidate,
  })
}

export function useSetBudgetAmount() {
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: (v: { budgetId: string; effectiveOn: string; centavos: number }) => api.setBudgetAmount(v.budgetId, v.effectiveOn, v.centavos),
    onSuccess: invalidate,
  })
}

export function useDeleteBudget() {
  const invalidate = useInvalidateBudgets()
  return useMutation({ mutationFn: api.deleteBudget, onSuccess: invalidate })
}

export function useSetExpectedIncome() {
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: (v: { period: string; centavos: number | null }) => api.setExpectedIncome(v.period, v.centavos),
    onSuccess: invalidate,
  })
}

export function useStartPeriod() {
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: (v: { period: string; previous: string }) => api.startPeriodFromPrevious(v.period, v.previous),
    onSuccess: invalidate,
  })
}

export function useCreateSubscription() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.createSubscription,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.categories })
      await qc.invalidateQueries({ queryKey: keys.budgets })
      await qc.invalidateQueries({ queryKey: keys.spent })
    },
  })
}

/** How many Transactions a Category has (null id = not asked yet). Always fresh: it decides what deleting needs. */
export function useCategoryTransactionCount(id: string | null) {
  return useQuery({
    queryKey: ['category-usage', id],
    queryFn: () => api.countCategoryTransactions(id!),
    enabled: id !== null,
    gcTime: 0,
  })
}

/** Deletes a Category. Everything that shows Categories, Budgets or spending is refreshed. */
export function useDeleteCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; moveTo: string | null }) => api.deleteCategory(v.id, v.moveTo),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.categories }),
        qc.invalidateQueries({ queryKey: keys.activity }),
        qc.invalidateQueries({ queryKey: keys.summary }),
        qc.invalidateQueries({ queryKey: keys.range }),
        qc.invalidateQueries({ queryKey: keys.budgets }),
        qc.invalidateQueries({ queryKey: keys.spent }),
      ])
    },
  })
}

export function useAddGiving() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { period: string; categories: Category[] }) => api.addGiving(v.period, v.categories),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.categories })
      await qc.invalidateQueries({ queryKey: keys.budgets })
      await qc.invalidateQueries({ queryKey: keys.spent })
    },
  })
}
