/**
 * Credit card bills, account balances and installments, on plain dates
 * ("YYYY-MM-DD") so the answer never depends on the device's time zone.
 *
 * A card closes its statement on `statementDay` (the cut-off) and the bill is
 * due on the next `dueDay` after that. A charge on or before the cut-off day
 * belongs to that month's statement; after it, to next month's. Days past the
 * end of a short month fall on its last day (a 31st cut-off closes on 28 Feb).
 */

export type DateKey = string

const pad = (n: number) => String(n).padStart(2, '0')
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

function parts(date: DateKey): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number)
  return { y: y ?? 1970, m: m ?? 1, d: d ?? 1 }
}

/** The given day in that month, moved to the month's last day when it doesn't exist. */
export function dayInMonth(year: number, month: number, day: number): DateKey {
  // Normalise month overflow (13 → January next year).
  const y = year + Math.floor((month - 1) / 12)
  const m = ((((month - 1) % 12) + 12) % 12) + 1
  return `${y}-${pad(m)}-${pad(Math.min(day, daysIn(y, m)))}`
}

export function addDaysKey(date: DateKey, days: number): DateKey {
  const { y, m, d } = parts(date)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function daysBetweenKeys(a: DateKey, b: DateKey): number {
  const pa = parts(a)
  const pb = parts(b)
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000)
}

/** Cut-off date of the statement a charge on `date` belongs to. */
export function statementClosing(date: DateKey, statementDay: number): DateKey {
  const { y, m } = parts(date)
  const thisMonth = dayInMonth(y, m, statementDay)
  return date <= thisMonth ? thisMonth : dayInMonth(y, m + 1, statementDay)
}

/** The bill's due date: the first `dueDay` after the cut-off. */
export function statementDue(closing: DateKey, dueDay: number): DateKey {
  const { y, m } = parts(closing)
  const sameMonth = dayInMonth(y, m, dueDay)
  return sameMonth > closing ? sameMonth : dayInMonth(y, m + 1, dueDay)
}

/** The cut-off before `closing` (one month earlier). */
export function previousClosing(closing: DateKey, statementDay: number): DateKey {
  const { y, m } = parts(closing)
  return dayInMonth(y, m - 1, statementDay)
}

export interface CardCharge {
  date: DateKey
  /** Positive for spending, negative for a refund. */
  amount: bigint
}

export interface CardBillPayment {
  /** Cut-off of the statement it pays. */
  statementDate: DateKey
  amount: bigint
}

/** `before`: due before you started tracking the card here, so taken as settled. */
export type StatementStatus = 'open' | 'due' | 'overdue' | 'paid' | 'nothing' | 'before'

export interface Statement {
  /** First day counted (the day after the previous cut-off). */
  from: DateKey
  closing: DateKey
  due: DateKey
  /** Charges minus refunds in the cycle. */
  total: bigint
  paid: bigint
  /** What is still owed on this bill (never below zero). */
  remaining: bigint
  status: StatementStatus
  /** Days until the due date (negative once overdue). */
  daysToDue: number
}

/**
 * The card's statements around `today`: the open one (still collecting
 * charges) and the `back` closed ones before it, newest first. Bills that were
 * already due before `trackedFrom` (the day the card was added) are `before`:
 * nothing owed, so an installment that started long ago doesn't show old bills
 * as overdue.
 */
export function cardStatements(
  card: { statementDay: number; dueDay: number },
  charges: readonly CardCharge[],
  payments: readonly CardBillPayment[],
  today: DateKey,
  back = 3,
  trackedFrom?: DateKey,
): Statement[] {
  const out: Statement[] = []
  let closing = statementClosing(today, card.statementDay)
  for (let i = 0; i <= back; i++) {
    const from = addDaysKey(previousClosing(closing, card.statementDay), 1)
    const total = charges
      .filter((c) => c.date >= from && c.date <= closing)
      .reduce((sum, c) => sum + c.amount, 0n)
    const paid = payments
      .filter((p) => p.statementDate === closing)
      .reduce((sum, p) => sum + p.amount, 0n)
    const due = statementDue(closing, card.dueDay)
    const owed = total - paid > 0n ? total - paid : 0n
    const daysToDue = daysBetweenKeys(today, due)
    const untracked = trackedFrom !== undefined && due < trackedFrom && closing < today
    const remaining = untracked ? 0n : owed
    const status: StatementStatus =
      closing >= today
        ? 'open'
        : total <= 0n
          ? 'nothing'
          : owed === 0n
            ? 'paid'
            : untracked
              ? 'before'
              : daysToDue < 0
                ? 'overdue'
                : 'due'
    out.push({ from, closing, due, total, paid, remaining, status, daysToDue })
    closing = previousClosing(closing, card.statementDay)
  }
  return out
}

/**
 * Where a refund lands compared with the purchase: on the same bill (it
 * already reduces what you pay) or on a later one (pay this bill in full, the
 * refund comes off the next).
 */
export function refundTiming(
  purchaseDate: DateKey,
  refundDate: DateKey,
  statementDay: number,
): { sameStatement: boolean; purchaseClosing: DateKey; refundClosing: DateKey } {
  const purchaseClosing = statementClosing(purchaseDate, statementDay)
  const refundClosing = statementClosing(refundDate, statementDay)
  return { sameStatement: purchaseClosing === refundClosing, purchaseClosing, refundClosing }
}

/** A card is valid until the last day of its expiry month. */
export function cardExpiry(
  expMonth: number,
  expYear: number,
  today: DateKey,
): { expiresOn: DateKey; daysLeft: number } {
  const year = expYear < 100 ? 2000 + expYear : expYear
  const expiresOn = dayInMonth(year, expMonth, 31)
  return { expiresOn, daysLeft: daysBetweenKeys(today, expiresOn) }
}

/** Every date a monthly item falls on between two dates (inclusive), within its months. */
export function monthlyDates(
  dayOfMonth: number,
  startMonth: string,
  endMonth: string | null,
  from: DateKey,
  to: DateKey,
): DateKey[] {
  const out: DateKey[] = []
  const start = parts(`${startMonth}-01`)
  let y = start.y
  let m = start.m
  for (let guard = 0; guard < 600; guard++) {
    const month = `${y}-${pad(m)}`
    if (endMonth && month > endMonth) break
    const date = dayInMonth(y, m, dayOfMonth)
    if (date > to) break
    if (date >= from) out.push(date)
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return out
}

/** "Month 2 of 10" for an installment in a given month; null outside its months. */
export function installmentProgress(
  startMonth: string,
  endMonth: string | null,
  month: string,
): { n: number; total: number | null } | null {
  if (month < startMonth || (endMonth && month > endMonth)) return null
  const index = (key: string) => {
    const { y, m } = parts(`${key}-01`)
    return y * 12 + m
  }
  return {
    n: index(month) - index(startMonth) + 1,
    total: endMonth ? index(endMonth) - index(startMonth) + 1 : null,
  }
}

/** The month `count` months after `startMonth` minus one: the last month of an installment. */
export function endMonthFor(startMonth: string, count: number): string {
  const { y, m } = parts(`${startMonth}-01`)
  const end = dayInMonth(y, m + count - 1, 1)
  return end.slice(0, 7)
}

export interface AccountMovement {
  date: DateKey
  /** Positive in, negative out. */
  amount: bigint
}

/** Balance on `today`: the opening balance plus movements from the opening day to today. */
export function accountBalance(
  opening: { amount: bigint; date: DateKey },
  movements: readonly AccountMovement[],
  today: DateKey,
): bigint {
  return movements
    .filter((mv) => mv.date >= opening.date && mv.date <= today)
    .reduce((sum, mv) => sum + mv.amount, opening.amount)
}
