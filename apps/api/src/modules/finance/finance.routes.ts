import { createRoute, z } from '@hono/zod-openapi'
import {
  CardPaymentDto,
  CardPaymentInput,
  CreditCardDto,
  CreditCardInput,
  FinanceAccountDto,
  FinanceAccountInput,
  WalletDto,
  FinanceCategoryDto,
  FinanceCategoryInput,
  FinanceMonth,
  FinanceOverviewDto,
  MonthDto,
  OverrideInput,
  RecurringRuleDto,
  RecurringRuleInput,
  TransactionDto,
  TransactionInput,
} from '@iplan/contracts'
import type { Month } from '@iplan/core'
import { requireAdmin, requireUser } from '../../shared/auth-guard'
import { createRouter, errorResponses } from '../../shared/openapi'
import type { FinanceService } from './finance.service'

const json = <T>(schema: T) => ({ 'application/json': { schema } })
const tags = ['Finance']
const Id = z.object({ id: z.uuid() })
const errors = { 401: errorResponses[401], 404: errorResponses[404], 422: errorResponses[422] }
const done = { 204: { description: 'Done' }, ...errors }

const r = {
  monthOf: createRoute({
    method: 'get',
    path: '/admin/users/{userId}/finance/months/{month}',
    tags: ['Admin'],
    summary: "Admin: someone's month (read-only, logged)",
    request: { params: z.object({ userId: z.string().min(1), month: FinanceMonth }) },
    responses: { 200: { description: 'Month', content: json(MonthDto) }, ...errors },
  }),
  month: createRoute({
    method: 'get',
    path: '/finance/months/{month}',
    tags,
    summary: 'One month: recurring lines with overrides, one-off transactions, summary, budgets',
    request: { params: z.object({ month: FinanceMonth }) },
    responses: { 200: { description: 'Month', content: json(MonthDto) }, ...errors },
  }),
  overview: createRoute({
    method: 'get',
    path: '/finance/overview',
    tags,
    summary: 'Monthly summaries for charts',
    request: { query: z.object({ from: FinanceMonth, to: FinanceMonth }) },
    responses: { 200: { description: 'Overview', content: json(FinanceOverviewDto) }, ...errors },
  }),
  categories: createRoute({
    method: 'get',
    path: '/finance/categories',
    tags,
    summary: 'Categories (defaults are created on first use)',
    responses: {
      200: { description: 'Categories', content: json(z.array(FinanceCategoryDto)) },
      ...errors,
    },
  }),
  createCategory: createRoute({
    method: 'post',
    path: '/finance/categories',
    tags,
    summary: 'Add a category',
    request: { body: { content: json(FinanceCategoryInput), required: true } },
    responses: { 201: { description: 'Category', content: json(FinanceCategoryDto) }, ...errors },
  }),
  updateCategory: createRoute({
    method: 'put',
    path: '/finance/categories/{id}',
    tags,
    summary: 'Edit a category or its monthly budget',
    request: { params: Id, body: { content: json(FinanceCategoryInput), required: true } },
    responses: { 200: { description: 'Category', content: json(FinanceCategoryDto) }, ...errors },
  }),
  deleteCategory: createRoute({
    method: 'delete',
    path: '/finance/categories/{id}',
    tags,
    summary: 'Delete a category',
    request: { params: Id },
    responses: done,
  }),
  rules: createRoute({
    method: 'get',
    path: '/finance/rules',
    tags,
    summary: 'Recurring income, deductions and fixed costs',
    responses: {
      200: { description: 'Rules', content: json(z.array(RecurringRuleDto)) },
      ...errors,
    },
  }),
  createRule: createRoute({
    method: 'post',
    path: '/finance/rules',
    tags,
    summary: 'Add a recurring line',
    request: { body: { content: json(RecurringRuleInput), required: true } },
    responses: { 201: { description: 'Rule', content: json(RecurringRuleDto) }, ...errors },
  }),
  updateRule: createRoute({
    method: 'put',
    path: '/finance/rules/{id}',
    tags,
    summary: 'Edit a recurring line (all months)',
    request: { params: Id, body: { content: json(RecurringRuleInput), required: true } },
    responses: { 200: { description: 'Rule', content: json(RecurringRuleDto) }, ...errors },
  }),
  deleteRule: createRoute({
    method: 'delete',
    path: '/finance/rules/{id}',
    tags,
    summary: 'Delete a recurring line',
    request: { params: Id },
    responses: done,
  }),
  setOverride: createRoute({
    method: 'put',
    path: '/finance/rules/{id}/months/{month}',
    tags,
    summary: 'Adjust or skip a recurring line for one month',
    request: {
      params: z.object({ id: z.uuid(), month: FinanceMonth }),
      body: { content: json(OverrideInput), required: true },
    },
    responses: done,
  }),
  clearOverride: createRoute({
    method: 'delete',
    path: '/finance/rules/{id}/months/{month}',
    tags,
    summary: 'Go back to the planned amount for that month',
    request: { params: z.object({ id: z.uuid(), month: FinanceMonth }) },
    responses: done,
  }),
  createTransaction: createRoute({
    method: 'post',
    path: '/finance/transactions',
    tags,
    summary: 'Add one-off income or spending',
    request: { body: { content: json(TransactionInput), required: true } },
    responses: { 201: { description: 'Transaction', content: json(TransactionDto) }, ...errors },
  }),
  transaction: createRoute({
    method: 'get',
    path: '/finance/transactions/{id}',
    tags,
    summary: 'One of your transactions',
    request: { params: Id },
    responses: { 200: { description: 'Transaction', content: json(TransactionDto) }, ...errors },
  }),
  updateTransaction: createRoute({
    method: 'put',
    path: '/finance/transactions/{id}',
    tags,
    summary: 'Edit a transaction',
    request: { params: Id, body: { content: json(TransactionInput), required: true } },
    responses: { 200: { description: 'Transaction', content: json(TransactionDto) }, ...errors },
  }),
  wallet: createRoute({
    method: 'get',
    path: '/finance/wallet',
    tags,
    summary: 'Accounts with balances, card bills and installments, and alerts',
    request: { query: z.object({ today: z.iso.date().optional() }) },
    responses: { 200: { description: 'Wallet', content: json(WalletDto) }, ...errors },
  }),
  accounts: createRoute({
    method: 'get',
    path: '/finance/accounts',
    tags,
    summary: 'Bank accounts, cash and e-wallets',
    responses: {
      200: { description: 'Accounts', content: json(z.array(FinanceAccountDto)) },
      ...errors,
    },
  }),
  createAccount: createRoute({
    method: 'post',
    path: '/finance/accounts',
    tags,
    summary: 'Add an account',
    request: { body: { content: json(FinanceAccountInput), required: true } },
    responses: { 201: { description: 'Account', content: json(FinanceAccountDto) }, ...errors },
  }),
  updateAccount: createRoute({
    method: 'put',
    path: '/finance/accounts/{id}',
    tags,
    summary: 'Edit an account',
    request: { params: Id, body: { content: json(FinanceAccountInput), required: true } },
    responses: { 200: { description: 'Account', content: json(FinanceAccountDto) }, ...errors },
  }),
  deleteAccount: createRoute({
    method: 'delete',
    path: '/finance/accounts/{id}',
    tags,
    summary: 'Delete an account (items paid from it keep their amounts)',
    request: { params: Id },
    responses: done,
  }),
  cards: createRoute({
    method: 'get',
    path: '/finance/cards',
    tags,
    summary: 'Credit cards (last 4 digits and expiry only)',
    responses: { 200: { description: 'Cards', content: json(z.array(CreditCardDto)) }, ...errors },
  }),
  createCard: createRoute({
    method: 'post',
    path: '/finance/cards',
    tags,
    summary: 'Add a credit card',
    request: { body: { content: json(CreditCardInput), required: true } },
    responses: { 201: { description: 'Card', content: json(CreditCardDto) }, ...errors },
  }),
  updateCard: createRoute({
    method: 'put',
    path: '/finance/cards/{id}',
    tags,
    summary: 'Edit a credit card',
    request: { params: Id, body: { content: json(CreditCardInput), required: true } },
    responses: { 200: { description: 'Card', content: json(CreditCardDto) }, ...errors },
  }),
  deleteCard: createRoute({
    method: 'delete',
    path: '/finance/cards/{id}',
    tags,
    summary: 'Delete a credit card',
    request: { params: Id },
    responses: done,
  }),
  payCard: createRoute({
    method: 'post',
    path: '/finance/cards/{id}/payments',
    tags,
    summary: 'Record a bill payment for one statement, and from which account',
    request: { params: Id, body: { content: json(CardPaymentInput), required: true } },
    responses: { 201: { description: 'Payment', content: json(CardPaymentDto) }, ...errors },
  }),
  deleteCardPayment: createRoute({
    method: 'delete',
    path: '/finance/card-payments/{id}',
    tags,
    summary: 'Undo a recorded bill payment',
    request: { params: Id },
    responses: done,
  }),
  deleteTransaction: createRoute({
    method: 'delete',
    path: '/finance/transactions/{id}',
    tags,
    summary: 'Delete a transaction',
    request: { params: Id },
    responses: done,
  }),
}

export function financeRoutes(service: FinanceService) {
  return createRouter()
    .openapi(r.monthOf, async (c) => {
      const { userId, month } = c.req.valid('param')
      return c.json(await service.monthOf(requireAdmin(c), userId, month as Month), 200)
    })
    .openapi(r.month, async (c) =>
      c.json(await service.month(requireUser(c), c.req.valid('param').month as Month), 200),
    )
    .openapi(r.overview, async (c) => {
      const { from, to } = c.req.valid('query')
      return c.json(await service.overview(requireUser(c), from as Month, to as Month), 200)
    })
    .openapi(r.categories, async (c) => c.json(await service.listCategories(requireUser(c)), 200))
    .openapi(r.createCategory, async (c) =>
      c.json(await service.createCategory(requireUser(c), c.req.valid('json')), 201),
    )
    .openapi(r.updateCategory, async (c) =>
      c.json(
        await service.updateCategory(requireUser(c), c.req.valid('param').id, c.req.valid('json')),
        200,
      ),
    )
    .openapi(r.deleteCategory, async (c) => {
      await service.deleteCategory(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
    .openapi(r.rules, async (c) => c.json(await service.listRules(requireUser(c)), 200))
    .openapi(r.createRule, async (c) =>
      c.json(await service.createRule(requireUser(c), c.req.valid('json')), 201),
    )
    .openapi(r.updateRule, async (c) =>
      c.json(
        await service.updateRule(requireUser(c), c.req.valid('param').id, c.req.valid('json')),
        200,
      ),
    )
    .openapi(r.deleteRule, async (c) => {
      await service.deleteRule(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
    .openapi(r.setOverride, async (c) => {
      const { id, month } = c.req.valid('param')
      await service.setOverride(requireUser(c), id, month as Month, c.req.valid('json'))
      return c.body(null, 204)
    })
    .openapi(r.clearOverride, async (c) => {
      const { id, month } = c.req.valid('param')
      await service.clearOverride(requireUser(c), id, month as Month)
      return c.body(null, 204)
    })
    .openapi(r.createTransaction, async (c) =>
      c.json(await service.createTransaction(requireUser(c), c.req.valid('json')), 201),
    )
    .openapi(r.transaction, async (c) =>
      c.json(await service.getTransaction(requireUser(c), c.req.valid('param').id), 200),
    )
    .openapi(r.updateTransaction, async (c) =>
      c.json(
        await service.updateTransaction(
          requireUser(c),
          c.req.valid('param').id,
          c.req.valid('json'),
        ),
        200,
      ),
    )
    .openapi(r.wallet, async (c) =>
      c.json(await service.wallet(requireUser(c), c.req.valid('query').today), 200),
    )
    .openapi(r.accounts, async (c) => c.json(await service.listAccounts(requireUser(c)), 200))
    .openapi(r.createAccount, async (c) =>
      c.json(await service.createAccount(requireUser(c), c.req.valid('json')), 201),
    )
    .openapi(r.updateAccount, async (c) =>
      c.json(
        await service.updateAccount(requireUser(c), c.req.valid('param').id, c.req.valid('json')),
        200,
      ),
    )
    .openapi(r.deleteAccount, async (c) => {
      await service.deleteAccount(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
    .openapi(r.cards, async (c) => c.json(await service.listCards(requireUser(c)), 200))
    .openapi(r.createCard, async (c) =>
      c.json(await service.createCard(requireUser(c), c.req.valid('json')), 201),
    )
    .openapi(r.updateCard, async (c) =>
      c.json(
        await service.updateCard(requireUser(c), c.req.valid('param').id, c.req.valid('json')),
        200,
      ),
    )
    .openapi(r.deleteCard, async (c) => {
      await service.deleteCard(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
    .openapi(r.payCard, async (c) =>
      c.json(
        await service.payCard(requireUser(c), c.req.valid('param').id, c.req.valid('json')),
        201,
      ),
    )
    .openapi(r.deleteCardPayment, async (c) => {
      await service.deleteCardPayment(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
    .openapi(r.deleteTransaction, async (c) => {
      await service.deleteTransaction(requireUser(c), c.req.valid('param').id)
      return c.body(null, 204)
    })
}
