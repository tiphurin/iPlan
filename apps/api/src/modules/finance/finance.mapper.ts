import type {
  CardPaymentDto,
  CreditCardDto,
  FinanceAccountDto,
  FinanceCategoryDto,
  RecurringRuleDto,
  TransactionDto,
} from '@iplan/contracts'
import { CardNetwork } from '@iplan/contracts'
import type {
  AccountRow,
  CardPaymentRow,
  CardRow,
  CategoryRow,
  RuleRow,
  TransactionRow,
} from './finance.repository'

export const toCategoryDto = (row: CategoryRow): FinanceCategoryDto => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  color: row.color,
  budgetMinor: row.budgetMinor?.toString() ?? null,
})

export const toRuleDto = (row: RuleRow): RecurringRuleDto => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  amountMinor: row.amountMinor.toString(),
  startMonth: row.startMonth,
  endMonth: row.endMonth,
  categoryId: row.categoryId,
  dayOfMonth: row.dayOfMonth,
  paymentMethod: row.paymentMethod,
  cardId: row.cardId,
  accountId: row.accountId,
})

export const toTransactionDto = (row: TransactionRow): TransactionDto => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  amountMinor: row.amountMinor.toString(),
  date: row.date,
  categoryId: row.categoryId,
  note: row.note,
  subcategory: row.subcategory,
  merchant: row.merchant,
  merchantDetail: row.merchantDetail,
  paymentMethod: row.paymentMethod,
  cardId: row.cardId,
  accountId: row.accountId,
  refundOfId: row.refundOfId,
})

export const toAccountDto = (row: AccountRow): FinanceAccountDto => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  institution: row.institution,
  color: row.color,
  openingBalanceMinor: row.openingBalanceMinor.toString(),
  openingDate: row.openingDate,
  archived: row.archived,
})

export const toCardDto = (row: CardRow): CreditCardDto => {
  const network = CardNetwork.safeParse(row.network)
  return {
    id: row.id,
    issuer: row.issuer,
    name: row.name,
    holderName: row.holderName,
    network: network.success ? network.data : null,
    last4: row.last4,
    expMonth: row.expMonth,
    expYear: row.expYear,
    statementDay: row.statementDay,
    dueDay: row.dueDay,
    supplementary: row.supplementary,
    color: row.color,
    archived: row.archived,
  }
}

export const toCardPaymentDto = (row: CardPaymentRow): CardPaymentDto => ({
  id: row.id,
  cardId: row.cardId,
  statementDate: row.statementDate,
  amountMinor: row.amountMinor.toString(),
  paidOn: row.paidOn,
  fromAccountId: row.fromAccountId,
  note: row.note,
})
