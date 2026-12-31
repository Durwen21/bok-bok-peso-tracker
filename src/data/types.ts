export type AccountType = 'cash' | 'ewallet' | 'bank' | 'credit_card'
export type CategoryKind = 'expense' | 'income'
export type TransactionKind = 'expense' | 'income'

export interface Account {
  id: string
  name: string
  type: AccountType
  opening_balance_centavos: number
  archived_at: string | null
  /** Logo choice: null = automatic (matched from the name), 'none', or a shipped logo id. */
  institution: string | null
}

export interface AccountWithBalance extends Account {
  balance_centavos: number
}

export interface Category {
  id: string
  name: string
  kind: CategoryKind
  icon: string
  slug: string | null
  position: number
  archived_at: string | null
}

export interface Transaction {
  id: string
  account_id: string
  category_id: string
  kind: TransactionKind
  amount_centavos: number
  occurred_on: string
  note: string | null
  transfer_id: string | null
  created_at: string
}

export interface Transfer {
  id: string
  from_account_id: string
  to_account_id: string
  amount_centavos: number
  occurred_on: string
  note: string | null
  created_at: string
}

/** One line in the Activity list: a Transaction or a Transfer. */
export type ActivityItem =
  | ({ type: 'transaction' } & Transaction)
  | ({ type: 'transfer' } & Transfer)

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  credit_card: 'Credit card',
}
