import { describe, expect, it } from 'vitest'
import {
  accountBalance,
  cardExpiry,
  cardStatements,
  dayInMonth,
  endMonthFor,
  installmentProgress,
  monthlyDates,
  refundTiming,
  statementClosing,
  statementDue,
} from './cards'

// Cut-off / due day pairs as Thai banks use them (due 10–20 days after the cut-off).
describe('statement dates', () => {
  it('puts a charge on or before the cut-off in that month, after it in the next', () => {
    expect(statementClosing('2026-12-15', 15)).toBe('2026-12-15')
    expect(statementClosing('2026-12-16', 15)).toBe('2027-01-15')
    expect(statementClosing('2026-12-01', 23)).toBe('2026-12-23')
    expect(statementClosing('2026-12-31', 28)).toBe('2027-01-28')
  })

  it('moves a cut-off that a short month lacks to its last day', () => {
    expect(dayInMonth(2027, 2, 31)).toBe('2027-02-28')
    expect(dayInMonth(2028, 2, 30)).toBe('2028-02-29')
    expect(statementClosing('2027-02-20', 30)).toBe('2027-02-28')
    expect(statementClosing('2027-03-01', 30)).toBe('2027-03-30')
  })

  it('is due on the next due day after the cut-off, same month or the next', () => {
    expect(statementDue('2026-12-15', 4)).toBe('2027-01-04')
    expect(statementDue('2026-12-23', 13)).toBe('2027-01-13')
    expect(statementDue('2026-12-07', 27)).toBe('2026-12-27') // due later the same month
    expect(statementDue('2026-12-17', 2)).toBe('2027-01-02') // over the new year
  })
})

describe('cardStatements', () => {
  const card = { statementDay: 15, dueDay: 4 }
  const charges = [
    { date: '2026-11-10', amount: 1_000_00n }, // Nov statement (closes 15 Nov)
    { date: '2026-11-20', amount: 590_00n }, // Dec statement
    { date: '2026-12-02', amount: 4_200_00n }, // Dec statement
    { date: '2026-12-10', amount: -590_00n }, // refund on the same bill
    { date: '2026-12-16', amount: 200_00n }, // Jan statement
  ]

  it('adds charges and refunds per cycle, newest first, and knows which is open', () => {
    const [open, dec, nov] = cardStatements(card, charges, [], '2026-12-16', 2)
    expect(open).toMatchObject({
      from: '2026-12-16',
      closing: '2027-01-15',
      total: 200_00n,
      status: 'open',
    })
    expect(dec).toMatchObject({
      from: '2026-11-16',
      closing: '2026-12-15',
      due: '2027-01-04',
      total: 4_200_00n,
      status: 'due',
      daysToDue: 19,
    })
    expect(nov).toMatchObject({ closing: '2026-11-15', total: 1_000_00n, status: 'overdue' })
  })

  it('counts a bill as paid only when payments cover it, and a cut-off day as still open', () => {
    const payments = [
      { statementDate: '2026-12-15', amount: 4_000_00n },
      { statementDate: '2026-11-15', amount: 1_000_00n },
    ]
    const [, dec, nov] = cardStatements(card, charges, payments, '2026-12-20', 2)
    expect(dec).toMatchObject({ paid: 4_000_00n, remaining: 200_00n, status: 'due' })
    expect(nov).toMatchObject({ remaining: 0n, status: 'paid' })
    const [onCutOff] = cardStatements(card, charges, [], '2026-12-15', 0)
    expect(onCutOff?.status).toBe('open')
  })

  it('takes bills due before the card was added as settled, not overdue', () => {
    const [, dec, nov] = cardStatements(card, charges, [], '2026-12-20', 2, '2026-12-10')
    expect(nov).toMatchObject({ total: 1_000_00n, remaining: 0n, status: 'before' })
    // Due after the card was added: still owed.
    expect(dec).toMatchObject({ remaining: 4_200_00n, status: 'due' })
  })

  it('says nothing is owed on a bill with no spending or only refunds', () => {
    const [, empty] = cardStatements(
      card,
      [{ date: '2026-12-01', amount: -100n }],
      [],
      '2026-12-20',
      1,
    )
    expect(empty).toMatchObject({ total: -100n, remaining: 0n, status: 'nothing' })
  })
})

describe('refundTiming', () => {
  it('same bill when the refund lands before the cut-off, next bill after it', () => {
    // Bought 10 Dec, refund 7–14 days later on a card cutting off the 15th.
    expect(refundTiming('2026-12-10', '2026-12-14', 15)).toMatchObject({ sameStatement: true })
    expect(refundTiming('2026-12-10', '2026-12-20', 15)).toEqual({
      sameStatement: false,
      purchaseClosing: '2026-12-15',
      refundClosing: '2027-01-15',
    })
  })
})

describe('cardExpiry', () => {
  it('is valid to the end of the expiry month, two-digit years too', () => {
    expect(cardExpiry(2, 28, '2027-12-01')).toEqual({ expiresOn: '2028-02-29', daysLeft: 90 })
    expect(cardExpiry(12, 2026, '2026-12-01').daysLeft).toBe(30)
    expect(cardExpiry(11, 2026, '2026-12-01').daysLeft).toBe(-1)
  })
})

describe('installments and monthly items', () => {
  it('lists the dates in a range, within the start and end months', () => {
    expect(monthlyDates(23, '2026-11', '2027-08', '2026-11-01', '2027-01-31')).toEqual([
      '2026-11-23',
      '2026-12-23',
      '2027-01-23',
    ])
    expect(monthlyDates(31, '2027-01', null, '2027-01-01', '2027-03-31')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ])
    expect(monthlyDates(5, '2026-12', '2026-12', '2026-01-01', '2027-12-31')).toEqual([
      '2026-12-05',
    ])
  })

  it('says which month of how many, and works out the last month from a count', () => {
    expect(endMonthFor('2026-11', 10)).toBe('2027-08')
    expect(endMonthFor('2026-12', 1)).toBe('2026-12')
    expect(installmentProgress('2026-11', '2027-08', '2026-12')).toEqual({ n: 2, total: 10 })
    expect(installmentProgress('2026-11', null, '2027-11')).toEqual({ n: 13, total: null })
    expect(installmentProgress('2026-11', '2027-08', '2027-09')).toBeNull()
    expect(installmentProgress('2026-11', '2027-08', '2026-10')).toBeNull()
  })
})

describe('accountBalance', () => {
  it('starts from the opening balance and adds movements up to today', () => {
    const balance = accountBalance(
      { amount: 10_000_00n, date: '2026-12-01' },
      [
        { date: '2026-11-30', amount: 999_00n }, // before the opening: already in it
        { date: '2026-12-01', amount: 50_000_00n }, // salary
        { date: '2026-12-04', amount: -4_200_00n }, // card bill
        { date: '2026-12-25', amount: -1_00n }, // after today
      ],
      '2026-12-10',
    )
    expect(balance).toBe(55_800_00n)
  })
})
