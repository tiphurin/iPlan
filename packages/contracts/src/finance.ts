import { z } from 'zod'

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM')
const Major = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount like 1500 or 1500.50')
const Minor = z.string().regex(/^-?\d+$/)
const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/)

export const FinanceMonth = Month

export const FinanceCategoryKind = z.enum(['income', 'expense'])
export const RecurringKind = z.enum(['income', 'deduction', 'fixed'])
export type RecurringKind = z.infer<typeof RecurringKind>
/** A refund gives back (part of) an expense, on its own date. */
export const TransactionKind = z.enum(['income', 'expense', 'refund'])
export const PaymentMethod = z.enum(['cash', 'transfer', 'card', 'other'])
export type PaymentMethod = z.infer<typeof PaymentMethod>
export const AccountKind = z.enum(['bank', 'cash', 'ewallet', 'other'])
export type AccountKind = z.infer<typeof AccountKind>
const DateKey = z.iso.date()
const Text = (max: number) => z.string().trim().max(max)
const Day = z.number().int().min(1).max(31)

export const FinanceCategoryDto = z.object({
  id: z.uuid(),
  kind: FinanceCategoryKind,
  name: z.string(),
  color: z.string(),
  budgetMinor: Minor.nullable(),
})
export type FinanceCategoryDto = z.infer<typeof FinanceCategoryDto>

export const FinanceCategoryInput = z.object({
  kind: FinanceCategoryKind,
  name: z.string().trim().min(1).max(40),
  color: Color.default('#94a3b8'),
  /** Monthly limit in baht; null removes it. */
  budget: Major.nullable().optional(),
})
export type FinanceCategoryInput = z.infer<typeof FinanceCategoryInput>

export const RecurringRuleDto = z.object({
  id: z.uuid(),
  kind: RecurringKind,
  name: z.string(),
  amountMinor: Minor,
  startMonth: Month,
  endMonth: Month.nullable(),
  categoryId: z.uuid().nullable(),
  dayOfMonth: Day.nullable(),
  paymentMethod: PaymentMethod.nullable(),
  cardId: z.uuid().nullable(),
  accountId: z.uuid().nullable(),
})
export type RecurringRuleDto = z.infer<typeof RecurringRuleDto>

export const RecurringRuleInput = z.object({
  kind: RecurringKind,
  name: z.string().trim().min(1).max(60),
  amount: Major,
  startMonth: Month,
  endMonth: Month.nullable().optional(),
  /** Instead of an end month: how many months (an installment of 10). */
  months: z.number().int().min(1).max(600).nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  dayOfMonth: Day.nullable().optional(),
  paymentMethod: PaymentMethod.nullable().optional(),
  cardId: z.uuid().nullable().optional(),
  accountId: z.uuid().nullable().optional(),
})
export type RecurringRuleInput = z.infer<typeof RecurringRuleInput>

export const OverrideInput = z.object({
  /** New amount for this month only; null skips the rule this month. */
  amount: Major.nullable(),
  note: z.string().trim().max(200).nullable().optional(),
})
export type OverrideInput = z.infer<typeof OverrideInput>

export const TransactionDto = z.object({
  id: z.uuid(),
  kind: TransactionKind,
  title: z.string(),
  amountMinor: Minor,
  date: z.iso.date(),
  categoryId: z.uuid().nullable(),
  note: z.string().nullable(),
  subcategory: z.string().nullable(),
  merchant: z.string().nullable(),
  merchantDetail: z.string().nullable(),
  paymentMethod: PaymentMethod.nullable(),
  cardId: z.uuid().nullable(),
  accountId: z.uuid().nullable(),
  refundOfId: z.uuid().nullable(),
})
export type TransactionDto = z.infer<typeof TransactionDto>

export const TransactionInput = z.object({
  kind: TransactionKind,
  title: z.string().trim().min(1).max(80),
  amount: Major,
  date: z.iso.date(),
  categoryId: z.uuid().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  subcategory: Text(40).nullable().optional(),
  merchant: Text(40).nullable().optional(),
  merchantDetail: Text(60).nullable().optional(),
  paymentMethod: PaymentMethod.nullable().optional(),
  cardId: z.uuid().nullable().optional(),
  accountId: z.uuid().nullable().optional(),
  /** Refunds only: the expense given back. */
  refundOfId: z.uuid().nullable().optional(),
})
export type TransactionInput = z.infer<typeof TransactionInput>

export const MonthLineDto = z.object({
  ruleId: z.uuid(),
  kind: RecurringKind,
  name: z.string(),
  amountMinor: Minor,
  plannedMinor: Minor,
  overridden: z.boolean(),
  note: z.string().nullable(),
  categoryId: z.uuid().nullable(),
})
export type MonthLineDto = z.infer<typeof MonthLineDto>

export const MonthSummaryDto = z.object({
  month: Month,
  grossIncomeMinor: Minor,
  deductionsMinor: Minor,
  netIncomeMinor: Minor,
  fixedCostsMinor: Minor,
  oneOffIncomeMinor: Minor,
  oneOffExpensesMinor: Minor,
  totalIncomeMinor: Minor,
  totalExpensesMinor: Minor,
  balanceMinor: Minor,
})
export type MonthSummaryDto = z.infer<typeof MonthSummaryDto>

export const MonthDto = z.object({
  month: Month,
  currency: z.string(),
  summary: MonthSummaryDto,
  lines: z.array(MonthLineDto),
  transactions: z.array(TransactionDto),
  categories: z.array(FinanceCategoryDto),
  budgets: z.array(
    z.object({
      categoryId: z.uuid(),
      limitMinor: Minor,
      spentMinor: Minor,
      remainingMinor: Minor,
      ratio: z.number(),
      status: z.enum(['ok', 'warning', 'over']),
    }),
  ),
  /** Spending per category this month (fixed costs + one-off), for the donut. */
  spendingByCategory: z.array(z.object({ categoryId: z.uuid().nullable(), spentMinor: Minor })),
})
export type MonthDto = z.infer<typeof MonthDto>

export const FinanceOverviewDto = z.object({
  currency: z.string(),
  months: z.array(MonthSummaryDto),
})
export type FinanceOverviewDto = z.infer<typeof FinanceOverviewDto>

// --- Accounts, credit cards, bills ------------------------------------------

export const FinanceAccountDto = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: AccountKind,
  institution: z.string().nullable(),
  color: z.string(),
  openingBalanceMinor: Minor,
  openingDate: DateKey,
  archived: z.boolean(),
})
export type FinanceAccountDto = z.infer<typeof FinanceAccountDto>

export const FinanceAccountInput = z.object({
  name: Text(40).min(1),
  kind: AccountKind,
  institution: Text(40).nullable().optional(),
  color: Color.default('#0f766e'),
  /** Balance on `openingDate`, in baht; may be negative (overdraft). */
  openingBalance: z
    .string()
    .trim()
    .regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Enter an amount like 15000 or -200.50'),
  openingDate: DateKey,
  archived: z.boolean().optional(),
})
export type FinanceAccountInput = z.infer<typeof FinanceAccountInput>

export const CardNetwork = z.enum(['visa', 'mastercard', 'jcb', 'amex', 'unionpay'])

export const CreditCardDto = z.object({
  id: z.uuid(),
  issuer: z.string(),
  name: z.string(),
  holderName: z.string().nullable(),
  network: CardNetwork.nullable(),
  /** Last 4 digits only; the full number and CVV are never stored. */
  last4: z.string().nullable(),
  expMonth: z.number().int().nullable(),
  expYear: z.number().int().nullable(),
  statementDay: Day,
  dueDay: Day,
  supplementary: z.boolean(),
  color: z.string(),
  archived: z.boolean(),
})
export type CreditCardDto = z.infer<typeof CreditCardDto>

export const CreditCardInput = z.object({
  issuer: Text(30).min(1),
  name: Text(40).min(1),
  holderName: Text(60).nullable().optional(),
  network: CardNetwork.nullable().optional(),
  last4: z
    .string()
    .regex(/^\d{4}$/, 'Last 4 digits only')
    .nullable()
    .optional(),
  expMonth: z.number().int().min(1).max(12).nullable().optional(),
  expYear: z.number().int().min(2000).max(2100).nullable().optional(),
  statementDay: Day,
  dueDay: Day,
  supplementary: z.boolean().optional(),
  color: Color.default('#1e293b'),
  archived: z.boolean().optional(),
})
export type CreditCardInput = z.infer<typeof CreditCardInput>

export const CardPaymentDto = z.object({
  id: z.uuid(),
  cardId: z.uuid(),
  statementDate: DateKey,
  amountMinor: Minor,
  paidOn: DateKey,
  fromAccountId: z.uuid().nullable(),
  note: z.string().nullable(),
})
export type CardPaymentDto = z.infer<typeof CardPaymentDto>

export const CardPaymentInput = z.object({
  /** Cut-off date of the statement being paid. */
  statementDate: DateKey,
  amount: Major,
  paidOn: DateKey,
  fromAccountId: z.uuid().nullable().optional(),
  note: Text(200).nullable().optional(),
})
export type CardPaymentInput = z.infer<typeof CardPaymentInput>

export const StatementDto = z.object({
  from: DateKey,
  closing: DateKey,
  due: DateKey,
  totalMinor: Minor,
  paidMinor: Minor,
  remainingMinor: Minor,
  status: z.enum(['open', 'due', 'overdue', 'paid', 'nothing', 'before']),
  daysToDue: z.number().int(),
  payments: z.array(CardPaymentDto),
})
export type StatementDto = z.infer<typeof StatementDto>

export const WalletAlertDto = z.object({
  kind: z.enum(['bill_due', 'bill_overdue', 'card_expiring', 'card_expired']),
  cardId: z.uuid(),
  date: DateKey,
  daysLeft: z.number().int(),
  amountMinor: Minor.nullable(),
})
export type WalletAlertDto = z.infer<typeof WalletAlertDto>

/** Accounts with balances, cards with their bills and installments, and what needs attention. */
export const WalletDto = z.object({
  today: DateKey,
  currency: z.string(),
  accounts: z.array(FinanceAccountDto.extend({ balanceMinor: Minor })),
  cards: z.array(
    CreditCardDto.extend({
      /** Open statement first, then the closed ones, newest first. */
      statements: z.array(StatementDto),
      /** Recurring charges on this card (installments, insurance), with progress. */
      recurring: z.array(
        z.object({
          ruleId: z.uuid(),
          name: z.string(),
          amountMinor: Minor,
          dayOfMonth: Day.nullable(),
          n: z.number().int().nullable(),
          total: z.number().int().nullable(),
          endMonth: Month.nullable(),
        }),
      ),
      expiresInDays: z.number().int().nullable(),
    }),
  ),
  alerts: z.array(WalletAlertDto),
  /** Past answers, offered as chips in the expense form. */
  suggestions: z.object({
    subcategories: z.array(z.string()),
    merchants: z.array(z.string()),
    merchantDetails: z.array(z.string()),
  }),
})
export type WalletDto = z.infer<typeof WalletDto>
