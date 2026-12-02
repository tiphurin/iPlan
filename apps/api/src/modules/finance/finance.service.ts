import type {
  CardPaymentDto,
  CardPaymentInput,
  CreditCardDto,
  CreditCardInput,
  FinanceAccountDto,
  FinanceAccountInput,
  WalletDto,
  FinanceCategoryDto,
  FinanceCategoryInput,
  FinanceOverviewDto,
  MonthDto,
  MonthSummaryDto,
  OverrideInput,
  RecurringRuleDto,
  RecurringRuleInput,
  TransactionDto,
  TransactionInput,
} from '@iplan/contracts'
import {
  type Month,
  type MonthlySummary,
  type RecurringRule,
  type Transaction,
  accountBalance,
  addDaysKey,
  budgetUsage,
  cardExpiry,
  cardStatements,
  endMonthFor,
  installmentProgress,
  linesForMonth,
  monthlyDates,
  monthRange,
  parseMoney,
  summarizeMonth,
} from '@iplan/core'
import type { AuditLog } from '../../shared/audit'
import { type SessionUser, isAdmin } from '../../shared/context'
import { forbidden, notFound, validationFailed } from '../../shared/errors'
import {
  toAccountDto,
  toCardDto,
  toCardPaymentDto,
  toCategoryDto,
  toRuleDto,
  toTransactionDto,
} from './finance.mapper'
import type {
  CategoryRow,
  FinanceRepository,
  OverrideRow,
  RuleRow,
  TransactionRow,
} from './finance.repository'

/** Personal finance is kept in baht. */
export const FINANCE_CURRENCY = 'THB'
const MAX_OVERVIEW_MONTHS = 24
/** Bills due within this many days are flagged; cards expiring within EXPIRY_DAYS too. */
const DUE_SOON_DAYS = 7
const EXPIRY_DAYS = 60

/** Today in Thailand, "YYYY-MM-DD". */
export function bangkokToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now)
}

/** A signed baht amount ("-200.50" allowed), for opening balances. */
function signedAmount(value: string, field: string): bigint {
  const negative = value.trim().startsWith('-')
  const parsed = amount(value.trim().replace(/^-/, ''), field, true)
  return negative ? -parsed : parsed
}

/** Built-in categories; names starting with "default:" are translated by the web app. */
const DEFAULT_CATEGORIES: { kind: 'income' | 'expense'; key: string; color: string }[] = [
  { kind: 'income', key: 'salary', color: '#16a34a' },
  { kind: 'income', key: 'bonus', color: '#0d9488' },
  { kind: 'income', key: 'other-income', color: '#64748b' },
  { kind: 'expense', key: 'food', color: '#f97316' },
  { kind: 'expense', key: 'transport', color: '#0ea5e9' },
  { kind: 'expense', key: 'bills', color: '#eab308' },
  { kind: 'expense', key: 'home', color: '#8b5cf6' },
  { kind: 'expense', key: 'shopping', color: '#ec4899' },
  { kind: 'expense', key: 'health', color: '#ef4444' },
  { kind: 'expense', key: 'fun', color: '#22c55e' },
  { kind: 'expense', key: 'other', color: '#94a3b8' },
]

const RESERVED_NAME = 'Names starting with "default:" are reserved'
const isBuiltInName = (name: string) => name.trim().toLowerCase().startsWith('default:')

/** Parses a baht amount; zero is only allowed where it means something (a month override). */
function amount(value: string, field: string, allowZero = false): bigint {
  let parsed: bigint
  try {
    parsed = parseMoney(value, FINANCE_CURRENCY).amount
  } catch (error) {
    throw validationFailed({ [field]: error instanceof Error ? error.message : 'Invalid amount' })
  }
  if (parsed < 0n || (!allowZero && parsed === 0n)) {
    throw validationFailed({ [field]: 'Amount must be above zero' })
  }
  return parsed
}

function monthBounds(month: Month): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y ?? 0, m ?? 1, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

const toSummaryDto = (s: MonthlySummary): MonthSummaryDto => ({
  month: s.month,
  grossIncomeMinor: s.grossIncome.toString(),
  deductionsMinor: s.deductions.toString(),
  netIncomeMinor: s.netIncome.toString(),
  fixedCostsMinor: s.fixedCosts.toString(),
  oneOffIncomeMinor: s.oneOffIncome.toString(),
  oneOffExpensesMinor: s.oneOffExpenses.toString(),
  totalIncomeMinor: s.totalIncome.toString(),
  totalExpensesMinor: s.totalExpenses.toString(),
  balanceMinor: s.balance.toString(),
})

const toCoreRule = (r: RuleRow): RecurringRule => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  amount: r.amountMinor,
  startMonth: r.startMonth as Month,
  ...(r.endMonth && { endMonth: r.endMonth as Month }),
  ...(r.categoryId && { categoryId: r.categoryId }),
})

/** A refund counts as negative spending in its own month. */
const toCoreTransaction = (t: TransactionRow): Transaction => ({
  id: t.id,
  amount: t.kind === 'refund' ? -t.amountMinor : t.amountMinor,
  kind: t.kind === 'refund' ? 'expense' : t.kind,
  month: t.date.slice(0, 7) as Month,
  ...(t.categoryId && { categoryId: t.categoryId }),
})

export class FinanceService {
  constructor(
    private readonly finance: FinanceRepository,
    private readonly audit: AuditLog,
  ) {}

  /** First visit creates the default categories. */
  private async categories(ownerId: string): Promise<CategoryRow[]> {
    const existing = await this.finance.categories(ownerId)
    if (existing.length > 0) return existing
    return this.finance.createCategories(
      DEFAULT_CATEGORIES.map((c, i) => ({
        ownerId,
        kind: c.kind,
        name: `default:${c.key}`,
        color: c.color,
        sortOrder: i,
      })),
    )
  }

  private async checkCategory(ownerId: string, categoryId: string | null | undefined) {
    if (!categoryId) return
    const all = await this.finance.categories(ownerId)
    if (!all.some((c) => c.id === categoryId))
      throw validationFailed({ categoryId: 'Unknown category' })
  }

  private async computeMonth(ownerId: string, month: Month, rules: RuleRow[]) {
    const { from, to } = monthBounds(month)
    const [overrides, transactions] = await Promise.all([
      this.finance.overrides(rules.map((r) => r.id)),
      this.finance.transactions(ownerId, from, to),
    ])
    const coreOverrides = overrides.map((o) => ({
      ruleId: o.ruleId,
      month: o.month as Month,
      amount: o.amountMinor,
      ...(o.note && { note: o.note }),
    }))
    const lines = linesForMonth(rules.map(toCoreRule), coreOverrides, month)
    const txs = transactions.map(toCoreTransaction)
    return { overrides, transactions, lines, txs, summary: summarizeMonth(lines, txs, month) }
  }

  /** An admin looking at someone's month (read-only, logged). */
  async monthOf(actor: SessionUser, ownerId: string, month: Month): Promise<MonthDto> {
    if (!isAdmin(actor)) throw forbidden('Admin only')
    if (!(await this.finance.userExists(ownerId))) throw notFound('User')
    await this.audit.record({
      actorId: actor.id,
      action: 'admin.view',
      entityType: 'finance',
      entityId: ownerId,
      data: { month },
    })
    // Looking must not write: no built-in categories are created for them.
    return this.month({ ...actor, id: ownerId }, month, true)
  }

  async month(actor: SessionUser, month: Month, readOnly = false): Promise<MonthDto> {
    const [categories, rules] = await Promise.all([
      readOnly ? this.finance.categories(actor.id) : this.categories(actor.id),
      this.finance.rules(actor.id),
    ])
    const { overrides, transactions, lines, txs, summary } = await this.computeMonth(
      actor.id,
      month,
      rules,
    )
    const notes = new Map(overrides.filter((o) => o.month === month).map((o) => [o.ruleId, o.note]))
    const budgets = budgetUsage(
      categories
        .filter((c) => c.kind === 'expense' && c.budgetMinor !== null)
        .map((c) => ({ categoryId: c.id, limit: c.budgetMinor ?? 0n })),
      lines,
      txs,
      month,
    )
    const spending = new Map<string | null, bigint>()
    for (const line of lines) {
      if (line.kind === 'fixed') {
        const key = line.categoryId ?? null
        spending.set(key, (spending.get(key) ?? 0n) + line.amount)
      }
    }
    for (const t of txs) {
      if (t.kind === 'expense') {
        const key = t.categoryId ?? null
        spending.set(key, (spending.get(key) ?? 0n) + t.amount)
      }
    }
    return {
      month,
      currency: FINANCE_CURRENCY,
      summary: toSummaryDto(summary),
      lines: lines.map((l) => ({
        ruleId: l.ruleId,
        kind: l.kind,
        name: l.name,
        amountMinor: l.amount.toString(),
        plannedMinor: l.planned.toString(),
        overridden: l.overridden,
        note: notes.get(l.ruleId) ?? null,
        categoryId: l.categoryId ?? null,
      })),
      transactions: transactions.map(toTransactionDto),
      categories: categories.map(toCategoryDto),
      budgets: budgets.map((b) => ({
        categoryId: b.categoryId,
        limitMinor: b.limit.toString(),
        spentMinor: b.spent.toString(),
        remainingMinor: b.remaining.toString(),
        ratio: Number.isFinite(b.ratio) ? b.ratio : 99,
        status: b.status,
      })),
      spendingByCategory: [...spending.entries()]
        .filter(([, v]) => v > 0n)
        .sort((a, b) => (a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1))
        .map(([categoryId, spent]) => ({ categoryId, spentMinor: spent.toString() })),
    }
  }

  /** Month-by-month summaries for charts (at most two years). */
  async overview(actor: SessionUser, from: Month, to: Month): Promise<FinanceOverviewDto> {
    const months = monthRange(from, to)
    if (months.length === 0 || months.length > MAX_OVERVIEW_MONTHS) {
      throw validationFailed({ to: `Choose 1 to ${MAX_OVERVIEW_MONTHS} months` })
    }
    const rules = await this.finance.rules(actor.id)
    const first = monthBounds(months[0] as Month).from
    const last = monthBounds(months.at(-1) as Month).to
    const [overrides, transactions] = await Promise.all([
      this.finance.overrides(rules.map((r) => r.id)),
      this.finance.transactions(actor.id, first, last),
    ])
    const coreRules = rules.map(toCoreRule)
    const coreOverrides = overrides.map((o) => ({
      ruleId: o.ruleId,
      month: o.month as Month,
      amount: o.amountMinor,
    }))
    const txs = transactions.map(toCoreTransaction)
    return {
      currency: FINANCE_CURRENCY,
      months: months.map((m) =>
        toSummaryDto(summarizeMonth(linesForMonth(coreRules, coreOverrides, m), txs, m)),
      ),
    }
  }

  // --- Categories ---------------------------------------------------------

  async listCategories(actor: SessionUser): Promise<FinanceCategoryDto[]> {
    return (await this.categories(actor.id)).map(toCategoryDto)
  }

  async createCategory(
    actor: SessionUser,
    input: FinanceCategoryInput,
  ): Promise<FinanceCategoryDto> {
    if (isBuiltInName(input.name)) throw validationFailed({ name: RESERVED_NAME })
    const existing = await this.categories(actor.id)
    const row = await this.finance.createCategory({
      ownerId: actor.id,
      kind: input.kind,
      name: input.name,
      color: input.color,
      budgetMinor: input.budget ? amount(input.budget, 'budget') : null,
      sortOrder: existing.length,
    })
    return toCategoryDto(row)
  }

  async updateCategory(
    actor: SessionUser,
    id: string,
    input: FinanceCategoryInput,
  ): Promise<FinanceCategoryDto> {
    // A built-in keeps its "default:" name; nothing else may take one.
    if (isBuiltInName(input.name)) {
      const current = (await this.finance.categories(actor.id)).find((c) => c.id === id)
      if (!current) throw notFound('Category')
      if (current.name !== input.name) throw validationFailed({ name: RESERVED_NAME })
    }
    const row = await this.finance.updateCategory(id, actor.id, {
      kind: input.kind,
      name: input.name,
      color: input.color,
      ...(input.budget !== undefined && {
        budgetMinor: input.budget === null ? null : amount(input.budget, 'budget'),
      }),
    })
    if (!row) throw notFound('Category')
    return toCategoryDto(row)
  }

  async deleteCategory(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteCategory(id, actor.id))) throw notFound('Category')
  }

  // --- Recurring rules ----------------------------------------------------

  async listRules(actor: SessionUser): Promise<RecurringRuleDto[]> {
    return (await this.finance.rules(actor.id)).map(toRuleDto)
  }

  private async ruleValues(actor: SessionUser, input: RecurringRuleInput) {
    // "10 months" sets the end month; it wins over an end month sent alongside.
    const endMonth = input.months ? endMonthFor(input.startMonth, input.months) : input.endMonth
    if (endMonth && endMonth < input.startMonth) {
      throw validationFailed({ endMonth: 'End month must be on or after the start month' })
    }
    await this.checkCategory(actor.id, input.categoryId)
    const pay = await this.checkPayment(actor.id, input)
    return {
      ownerId: actor.id,
      kind: input.kind,
      name: input.name,
      amountMinor: amount(input.amount, 'amount'),
      startMonth: input.startMonth,
      endMonth: endMonth ?? null,
      categoryId: input.categoryId ?? null,
      dayOfMonth: input.dayOfMonth ?? null,
      ...pay,
    }
  }

  /**
   * How it was paid: a card must be one of the owner's cards, an account one of
   * their accounts. Paying by card needs the card.
   */
  private async checkPayment(
    ownerId: string,
    input: {
      paymentMethod?: 'cash' | 'transfer' | 'card' | 'other' | null | undefined
      cardId?: string | null | undefined
      accountId?: string | null | undefined
    },
  ) {
    const method = input.paymentMethod ?? null
    const cardId = method === 'card' ? (input.cardId ?? null) : null
    if (method === 'card' && !cardId) throw validationFailed({ cardId: 'Choose the card' })
    if (cardId && !(await this.finance.cards(ownerId)).some((c) => c.id === cardId)) {
      throw validationFailed({ cardId: 'Unknown card' })
    }
    const accountId = method === 'card' ? null : (input.accountId ?? null)
    if (accountId && !(await this.finance.accounts(ownerId)).some((a) => a.id === accountId)) {
      throw validationFailed({ accountId: 'Unknown account' })
    }
    return { paymentMethod: method, cardId, accountId }
  }

  async createRule(actor: SessionUser, input: RecurringRuleInput): Promise<RecurringRuleDto> {
    const row = await this.finance.createRule(await this.ruleValues(actor, input))
    await this.audit.record({
      actorId: actor.id,
      action: 'finance.rule.create',
      entityType: 'recurring_rule',
      entityId: row.id,
      data: { kind: row.kind },
    })
    return toRuleDto(row)
  }

  async updateRule(
    actor: SessionUser,
    id: string,
    input: RecurringRuleInput,
  ): Promise<RecurringRuleDto> {
    const row = await this.finance.updateRule(id, actor.id, await this.ruleValues(actor, input))
    if (!row) throw notFound('Rule')
    return toRuleDto(row)
  }

  async deleteRule(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteRule(id, actor.id))) throw notFound('Rule')
  }

  private async ownRule(actor: SessionUser, ruleId: string) {
    const rule = (await this.finance.rules(actor.id)).find((r) => r.id === ruleId)
    if (!rule) throw notFound('Rule')
    return rule
  }

  /** Change one month only: a different amount, or skip it (amount null). */
  async setOverride(
    actor: SessionUser,
    ruleId: string,
    month: Month,
    input: OverrideInput,
  ): Promise<void> {
    await this.ownRule(actor, ruleId)
    await this.finance.setOverride({
      ruleId,
      month,
      amountMinor: input.amount === null ? null : amount(input.amount, 'amount', true),
      note: input.note ?? null,
    })
  }

  async clearOverride(actor: SessionUser, ruleId: string, month: Month): Promise<void> {
    await this.ownRule(actor, ruleId)
    await this.finance.clearOverride(ruleId, month)
  }

  // --- One-off transactions -------------------------------------------------

  private async transactionValues(actor: SessionUser, input: TransactionInput, selfId?: string) {
    const amountMinor = amount(input.amount, 'amount')
    const clean = (v: string | null | undefined) => (v?.trim() ? v.trim() : null)
    if (input.kind === 'refund') {
      // A refund belongs to one of your expenses and goes back the way it was paid.
      const original = input.refundOfId
        ? await this.finance.findTransaction(input.refundOfId, actor.id)
        : null
      if (!original || original.kind !== 'expense' || original.id === selfId) {
        throw validationFailed({ refundOfId: 'Choose the expense being refunded' })
      }
      if (amountMinor > original.amountMinor) {
        throw validationFailed({ amount: 'A refund can’t be more than what was paid' })
      }
      if (input.date < original.date) {
        throw validationFailed({ date: 'A refund can’t be before the purchase' })
      }
      return {
        ownerId: actor.id,
        kind: 'refund' as const,
        title: input.title,
        amountMinor,
        date: input.date,
        categoryId: original.categoryId,
        note: input.note ?? null,
        subcategory: original.subcategory,
        merchant: original.merchant,
        merchantDetail: original.merchantDetail,
        paymentMethod: original.paymentMethod,
        cardId: original.cardId,
        accountId: original.accountId,
        refundOfId: original.id,
      }
    }
    await this.checkCategory(actor.id, input.categoryId)
    return {
      ownerId: actor.id,
      kind: input.kind,
      title: input.title,
      amountMinor,
      date: input.date,
      categoryId: input.categoryId ?? null,
      note: input.note ?? null,
      subcategory: clean(input.subcategory),
      merchant: clean(input.merchant),
      merchantDetail: clean(input.merchantDetail),
      ...(await this.checkPayment(actor.id, input)),
      refundOfId: null,
    }
  }

  async createTransaction(actor: SessionUser, input: TransactionInput): Promise<TransactionDto> {
    return toTransactionDto(
      await this.finance.createTransaction(await this.transactionValues(actor, input)),
    )
  }

  async getTransaction(actor: SessionUser, id: string): Promise<TransactionDto> {
    const row = await this.finance.findTransaction(id, actor.id)
    if (!row) throw notFound('Transaction')
    return toTransactionDto(row)
  }

  async updateTransaction(
    actor: SessionUser,
    id: string,
    input: TransactionInput,
  ): Promise<TransactionDto> {
    const row = await this.finance.updateTransaction(
      id,
      actor.id,
      await this.transactionValues(actor, input, id),
    )
    if (!row) throw notFound('Transaction')
    return toTransactionDto(row)
  }

  async deleteTransaction(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteTransaction(id, actor.id))) throw notFound('Transaction')
  }

  // --- Accounts ---------------------------------------------------------------

  async listAccounts(actor: SessionUser): Promise<FinanceAccountDto[]> {
    return (await this.finance.accounts(actor.id)).map(toAccountDto)
  }

  private accountValues(input: FinanceAccountInput) {
    return {
      name: input.name,
      kind: input.kind,
      institution: input.institution ?? null,
      color: input.color,
      openingBalanceMinor: signedAmount(input.openingBalance, 'openingBalance'),
      openingDate: input.openingDate,
      ...(input.archived !== undefined && { archived: input.archived }),
    }
  }

  async createAccount(actor: SessionUser, input: FinanceAccountInput): Promise<FinanceAccountDto> {
    const existing = await this.finance.accounts(actor.id)
    const row = await this.finance.createAccount({
      ownerId: actor.id,
      ...this.accountValues(input),
      sortOrder: existing.length,
    })
    return toAccountDto(row)
  }

  async updateAccount(
    actor: SessionUser,
    id: string,
    input: FinanceAccountInput,
  ): Promise<FinanceAccountDto> {
    const row = await this.finance.updateAccount(id, actor.id, this.accountValues(input))
    if (!row) throw notFound('Account')
    return toAccountDto(row)
  }

  /** Deleting keeps the history: items paid from it simply lose the link. */
  async deleteAccount(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteAccount(id, actor.id))) throw notFound('Account')
  }

  // --- Credit cards -----------------------------------------------------------

  async listCards(actor: SessionUser): Promise<CreditCardDto[]> {
    return (await this.finance.cards(actor.id)).map(toCardDto)
  }

  private cardValues(input: CreditCardInput) {
    if (((input.expMonth ?? null) === null) !== ((input.expYear ?? null) === null)) {
      throw validationFailed({ expMonth: 'Give both the month and the year' })
    }
    return {
      issuer: input.issuer,
      name: input.name,
      holderName: input.holderName ?? null,
      network: input.network ?? null,
      last4: input.last4 ?? null,
      expMonth: input.expMonth ?? null,
      expYear: input.expYear ?? null,
      statementDay: input.statementDay,
      dueDay: input.dueDay,
      supplementary: input.supplementary ?? false,
      color: input.color,
      ...(input.archived !== undefined && { archived: input.archived }),
    }
  }

  async createCard(actor: SessionUser, input: CreditCardInput): Promise<CreditCardDto> {
    const existing = await this.finance.cards(actor.id)
    const row = await this.finance.createCard({
      ownerId: actor.id,
      ...this.cardValues(input),
      sortOrder: existing.length,
    })
    await this.audit.record({
      actorId: actor.id,
      action: 'finance.card.create',
      entityType: 'credit_card',
      entityId: row.id,
    })
    return toCardDto(row)
  }

  async updateCard(actor: SessionUser, id: string, input: CreditCardInput): Promise<CreditCardDto> {
    const row = await this.finance.updateCard(id, actor.id, this.cardValues(input))
    if (!row) throw notFound('Card')
    return toCardDto(row)
  }

  /** Deleting a card deletes its bill payments; expenses keep their amounts but lose the card. */
  async deleteCard(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteCard(id, actor.id))) throw notFound('Card')
  }

  async payCard(
    actor: SessionUser,
    cardId: string,
    input: CardPaymentInput,
  ): Promise<CardPaymentDto> {
    if (!(await this.finance.cards(actor.id)).some((c) => c.id === cardId)) {
      throw notFound('Card')
    }
    const { accountId } = await this.checkPayment(actor.id, {
      paymentMethod: 'transfer',
      accountId: input.fromAccountId ?? null,
    })
    const row = await this.finance.createCardPayment({
      ownerId: actor.id,
      cardId,
      statementDate: input.statementDate,
      amountMinor: amount(input.amount, 'amount'),
      paidOn: input.paidOn,
      fromAccountId: accountId,
      note: input.note ?? null,
    })
    return toCardPaymentDto(row)
  }

  async deleteCardPayment(actor: SessionUser, id: string): Promise<void> {
    if (!(await this.finance.deleteCardPayment(id, actor.id))) throw notFound('Payment')
  }

  // --- Wallet: balances, bills, alerts -----------------------------------------

  /**
   * Accounts with their balance today, each card's bills (open, then the last
   * three) with installments on it, and what needs attention: bills due soon or
   * overdue, cards expiring. Everything is worked out from the records, so
   * editing an expense or a payment changes it at once.
   */
  async wallet(actor: SessionUser, today = bangkokToday()): Promise<WalletDto> {
    const [accounts, cards, payments, rules] = await Promise.all([
      this.finance.accounts(actor.id),
      this.finance.cards(actor.id),
      this.finance.cardPayments(actor.id),
      this.finance.rules(actor.id),
    ])
    const earliestOpening = accounts.reduce(
      (min, a) => (a.openingDate < min ? a.openingDate : min),
      addDaysKey(today, -200),
    )
    const from = earliestOpening
    const to = addDaysKey(today, 40)
    const [transactions, overrides, details] = await Promise.all([
      this.finance.transactionsFor(actor.id, from, to),
      this.finance.overrides(rules.map((r) => r.id)),
      this.finance.recentDetails(actor.id),
    ])
    const overrideOf = new Map(overrides.map((o) => [`${o.ruleId}:${o.month}`, o]))
    const occurrences = (rule: RuleRow, fallbackDay: number, start: string, end: string) =>
      monthlyDates(rule.dayOfMonth ?? fallbackDay, rule.startMonth, rule.endMonth, start, end)
        .map((date) => {
          const o: OverrideRow | undefined = overrideOf.get(`${rule.id}:${date.slice(0, 7)}`)
          return { date, amount: o ? o.amountMinor : rule.amountMinor }
        })
        .filter((x): x is { date: string; amount: bigint } => x.amount !== null && x.amount > 0n)

    const month = today.slice(0, 7)
    const cardDtos = cards.map((card) => {
      const charges = [
        ...transactions
          .filter((t) => t.cardId === card.id && t.kind !== 'income')
          .map((t) => ({
            date: t.date,
            amount: t.kind === 'refund' ? -t.amountMinor : t.amountMinor,
          })),
        ...rules
          .filter((r) => r.cardId === card.id && r.kind !== 'income')
          .flatMap((r) => occurrences(r, card.statementDay, from, to)),
      ]
      const own = payments.filter((p) => p.cardId === card.id)
      const statements = cardStatements(
        card,
        charges,
        own.map((p) => ({ statementDate: p.statementDate, amount: p.amountMinor })),
        today,
        3,
        bangkokToday(card.createdAt),
      ).map((st) => ({
        from: st.from,
        closing: st.closing,
        due: st.due,
        totalMinor: st.total.toString(),
        paidMinor: st.paid.toString(),
        remainingMinor: st.remaining.toString(),
        status: st.status,
        daysToDue: st.daysToDue,
        payments: own.filter((p) => p.statementDate === st.closing).map(toCardPaymentDto),
      }))
      const expiry =
        card.expMonth && card.expYear ? cardExpiry(card.expMonth, card.expYear, today) : null
      return {
        ...toCardDto(card),
        statements,
        recurring: rules
          .filter((r) => r.cardId === card.id)
          .map((r) => {
            const progress = installmentProgress(r.startMonth, r.endMonth, month)
            return {
              ruleId: r.id,
              name: r.name,
              amountMinor: r.amountMinor.toString(),
              dayOfMonth: r.dayOfMonth,
              n: progress?.n ?? null,
              total: progress?.total ?? null,
              endMonth: r.endMonth as WalletDto['cards'][number]['recurring'][number]['endMonth'],
            }
          }),
        expiresInDays: expiry?.daysLeft ?? null,
      }
    })

    const alerts: WalletDto['alerts'] = []
    for (const card of cardDtos) {
      if (card.archived) continue
      for (const st of card.statements) {
        if (st.status === 'overdue' || (st.status === 'due' && st.daysToDue <= DUE_SOON_DAYS)) {
          alerts.push({
            kind: st.status === 'overdue' ? 'bill_overdue' : 'bill_due',
            cardId: card.id,
            date: st.due,
            daysLeft: st.daysToDue,
            amountMinor: st.remainingMinor,
          })
        }
      }
      if (card.expiresInDays !== null && card.expiresInDays <= EXPIRY_DAYS) {
        alerts.push({
          kind: card.expiresInDays < 0 ? 'card_expired' : 'card_expiring',
          cardId: card.id,
          date: addDaysKey(today, card.expiresInDays),
          daysLeft: card.expiresInDays,
          amountMinor: null,
        })
      }
    }
    alerts.sort((a, b) => a.daysLeft - b.daysLeft)

    const accountDtos = accounts.map((account) => {
      const movements = [
        ...transactions
          .filter((t) => t.accountId === account.id && t.paymentMethod !== 'card')
          .map((t) => ({
            date: t.date,
            amount: t.kind === 'expense' ? -t.amountMinor : t.amountMinor,
          })),
        ...payments
          .filter((p) => p.fromAccountId === account.id)
          .map((p) => ({ date: p.paidOn, amount: -p.amountMinor })),
        ...rules
          .filter((r) => r.accountId === account.id && !r.cardId)
          .flatMap((r) =>
            occurrences(r, 1, account.openingDate, today).map((o) => ({
              date: o.date,
              amount: r.kind === 'income' ? o.amount : -o.amount,
            })),
          ),
      ]
      return {
        ...toAccountDto(account),
        balanceMinor: accountBalance(
          { amount: account.openingBalanceMinor, date: account.openingDate },
          movements,
          today,
        ).toString(),
      }
    })

    const distinct = (values: (string | null)[]) =>
      [...new Set(values.filter((v): v is string => Boolean(v)))].slice(0, 20)
    return {
      today,
      currency: FINANCE_CURRENCY,
      accounts: accountDtos,
      cards: cardDtos,
      alerts,
      suggestions: {
        subcategories: distinct(details.map((d) => d.subcategory)),
        merchants: distinct(details.map((d) => d.merchant)),
        merchantDetails: distinct(details.map((d) => d.merchantDetail)),
      },
    }
  }
}
