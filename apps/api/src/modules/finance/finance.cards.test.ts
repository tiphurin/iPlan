import { beforeEach, describe, expect, it } from 'vitest'
import { FakeAudit, InMemoryFinance, users } from '../../testing/fakes'
import { FinanceService } from './finance.service'

const demoCard = {
  issuer: 'Demo Bank',
  name: 'Platinum',
  holderName: 'Demo Owner',
  network: 'visa' as const,
  last4: '1234',
  expMonth: 1,
  expYear: 2027,
  statementDay: 15,
  dueDay: 4,
  color: '#1d4ed8',
}

describe('FinanceService: cards, accounts, bills', () => {
  let repo: InMemoryFinance
  let service: FinanceService

  beforeEach(() => {
    repo = new InMemoryFinance()
    service = new FinanceService(repo, new FakeAudit())
  })

  it('keeps only the last 4 digits and expiry, and refuses a half expiry', async () => {
    const card = await service.createCard(users.owner, demoCard)
    expect(card).toMatchObject({ last4: '1234', expMonth: 1, expYear: 2027, supplementary: false })
    expect(JSON.stringify(card)).not.toMatch(/cvv|number/i)
    await expect(
      service.createCard(users.owner, { ...demoCard, expYear: null }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { expMonth: expect.any(String) },
    })
  })

  it('adds card spending, refunds and installments to the right bill, with alerts', async () => {
    const card = await service.createCard(users.owner, demoCard)
    const salary = await service.createAccount(users.owner, {
      name: 'Salary',
      kind: 'bank',
      openingBalance: '10000',
      openingDate: '2026-12-01',
      color: '#0f766e',
    })
    const shirt = await service.createTransaction(users.owner, {
      kind: 'expense',
      title: 'Shirt',
      amount: '590',
      date: '2026-12-10',
      paymentMethod: 'card',
      cardId: card.id,
      subcategory: 'Clothes',
      merchant: 'Mall',
      merchantDetail: 'Central World',
    })
    // Returned; the money comes back after the cut-off, so on next month's bill.
    const refund = await service.createTransaction(users.owner, {
      kind: 'refund',
      title: 'Shirt returned',
      amount: '590',
      date: '2026-12-20',
      refundOfId: shirt.id,
    })
    expect(refund).toMatchObject({ kind: 'refund', cardId: card.id, subcategory: 'Clothes' })
    await service.createRule(users.owner, {
      kind: 'fixed',
      name: 'Laptop',
      amount: '4590',
      startMonth: '2026-11',
      months: 10,
      dayOfMonth: 23,
      paymentMethod: 'card',
      cardId: card.id,
    })
    await service.createRule(users.owner, {
      kind: 'income',
      name: 'Salary',
      amount: '50000',
      startMonth: '2026-01',
      dayOfMonth: 25,
      paymentMethod: 'transfer',
      accountId: salary.id,
    })

    const wallet = await service.wallet(users.owner, '2026-12-28')
    const [open, dec] = wallet.cards[0]?.statements ?? []
    // Dec bill (16 Nov–15 Dec): Nov 23 installment + shirt.
    expect(dec).toMatchObject({
      closing: '2026-12-15',
      due: '2027-01-04',
      totalMinor: String(4_590_00 + 590_00),
      status: 'due',
    })
    // Open bill (16 Dec–15 Jan): refund − 590 + Dec 23 installment.
    expect(open).toMatchObject({ totalMinor: String(4_590_00 - 590_00), status: 'open' })
    expect(wallet.cards[0]?.recurring[0]).toMatchObject({
      name: 'Laptop',
      n: 2,
      total: 10,
      endMonth: '2027-08',
    })
    // Due in 7 days → alert; card expires in Jan 2027 → alert.
    expect(wallet.alerts.map((a) => a.kind)).toEqual(['bill_due', 'card_expiring'])
    // Salary on the 25th lands in the account.
    expect(wallet.accounts[0]?.balanceMinor).toBe(String(60_000_00))
    expect(wallet.suggestions).toEqual({
      subcategories: ['Clothes'],
      merchants: ['Mall'],
      merchantDetails: ['Central World'],
    })

    // Paying the bill from the salary account clears it and lowers the balance.
    await service.payCard(users.owner, card.id, {
      statementDate: '2026-12-15',
      amount: String(4_590 + 590),
      paidOn: '2026-12-28',
      fromAccountId: salary.id,
    })
    const paid = await service.wallet(users.owner, '2026-12-28')
    expect(paid.cards[0]?.statements[1]).toMatchObject({ status: 'paid', remainingMinor: '0' })
    expect(paid.accounts[0]?.balanceMinor).toBe(String(60_000_00 - 5_180_00))
    expect(paid.alerts.map((a) => a.kind)).toEqual(['card_expiring'])
  })

  it('refuses refunds that are not for one of your expenses or are too big', async () => {
    const meal = await service.createTransaction(users.owner, {
      kind: 'expense',
      title: 'Meal',
      amount: '100',
      date: '2026-12-01',
    })
    const refund = (over: object) =>
      service.createTransaction(users.owner, {
        kind: 'refund',
        title: 'Back',
        amount: '50',
        date: '2026-12-02',
        refundOfId: meal.id,
        ...over,
      })
    await expect(refund({ amount: '101' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(refund({ date: '2026-11-30' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(refund({ refundOfId: null })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    // Someone else's expense is "not found" for you.
    await expect(
      service.createTransaction(users.editor, {
        kind: 'refund',
        title: 'Back',
        amount: '50',
        date: '2026-12-02',
        refundOfId: meal.id,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    // The refund form loads the original; it's "not found" for anyone else.
    expect(await service.getTransaction(users.owner, meal.id)).toMatchObject({ title: 'Meal' })
    await expect(service.getTransaction(users.editor, meal.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    // A refund lowers the month's spending.
    await refund({})
    const month = await service.month(users.owner, '2026-12')
    expect(month.summary.oneOffExpensesMinor).toBe('5000')
  })

  it('needs your own card and account, and a card when paying by card', async () => {
    const other = await service.createCard(users.editor, demoCard)
    const base = { kind: 'expense' as const, title: 'X', amount: '1', date: '2026-12-01' }
    await expect(
      service.createTransaction(users.owner, { ...base, paymentMethod: 'card' }),
    ).rejects.toMatchObject({ fields: { cardId: 'Choose the card' } })
    await expect(
      service.createTransaction(users.owner, { ...base, paymentMethod: 'card', cardId: other.id }),
    ).rejects.toMatchObject({ fields: { cardId: 'Unknown card' } })
    await expect(
      service.payCard(users.owner, other.id, {
        statementDate: '2026-12-15',
        amount: '1',
        paidOn: '2026-12-16',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    // Cash drops a card that was sent along.
    const cash = await service.createTransaction(users.owner, {
      ...base,
      paymentMethod: 'cash',
      cardId: other.id,
    })
    expect(cash.cardId).toBeNull()
  })

  it('edits everything later without losing data', async () => {
    const card = await service.createCard(users.owner, demoCard)
    const updated = await service.updateCard(users.owner, card.id, {
      ...demoCard,
      last4: '9876',
      expMonth: 3,
      expYear: 2031,
      holderName: 'Someone Else',
      supplementary: true,
    })
    expect(updated).toMatchObject({ id: card.id, last4: '9876', supplementary: true })
    const rule = await service.createRule(users.owner, {
      kind: 'fixed',
      name: 'Insurance',
      amount: '1500',
      startMonth: '2026-01',
      dayOfMonth: 1,
      paymentMethod: 'card',
      cardId: card.id,
    })
    const edited = await service.updateRule(users.owner, rule.id, {
      kind: 'fixed',
      name: 'Insurance',
      amount: '2200',
      startMonth: '2026-01',
      endMonth: '2030-12',
      dayOfMonth: 2,
      paymentMethod: 'card',
      cardId: card.id,
    })
    expect(edited).toMatchObject({ amountMinor: '220000', endMonth: '2030-12', dayOfMonth: 2 })
    // Deleting a card keeps the expense, just without the card.
    const tx = await service.createTransaction(users.owner, {
      kind: 'expense',
      title: 'Coffee',
      amount: '80',
      date: '2026-12-01',
      paymentMethod: 'card',
      cardId: card.id,
    })
    await service.deleteCard(users.owner, card.id)
    expect((await service.month(users.owner, '2026-12')).transactions.map((t) => t.id)).toContain(
      tx.id,
    )
  })
})
