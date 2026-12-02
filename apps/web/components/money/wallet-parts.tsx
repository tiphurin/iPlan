'use client'

import type { PaymentMethod, WalletAlertDto, WalletDto } from '@iplan/contracts'
import { AlarmClock, Banknote, CreditCard, Landmark, ShieldAlert, Wallet } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/cn'
import { fmt } from '@/lib/expenses'
import { useFormat } from '@/lib/use-format'

export type WalletCard = WalletDto['cards'][number]
export type WalletAccount = WalletDto['accounts'][number]
export type StatementView = WalletCard['statements'][number]

export const METHOD_ICON: Record<PaymentMethod, typeof Banknote> = {
  cash: Banknote,
  transfer: Landmark,
  card: CreditCard,
  other: Wallet,
}

/** "Demo Bank Platinum ·1234" — how a card is named in lists and pickers. */
export function cardLabel(card: Pick<WalletCard, 'issuer' | 'name' | 'last4'>): string {
  return `${card.issuer} ${card.name}${card.last4 ? ` ·${card.last4}` : ''}`
}

/** Coloured pill for a bill: open / due in N days / overdue / paid. */
export function StatementPill({ statement }: { statement: StatementView }) {
  const t = useTranslations('finance.bill')
  const tone = {
    open: 'bg-muted text-muted-foreground',
    due: statement.daysToDue <= 7 ? 'bg-warning/15 text-warning' : 'bg-l1/10 text-l1',
    overdue: 'bg-danger/12 text-danger',
    paid: 'bg-success/12 text-success',
    nothing: 'bg-muted text-muted-foreground',
    before: 'bg-muted text-muted-foreground',
  }[statement.status]
  const text =
    statement.status === 'due'
      ? statement.daysToDue === 0
        ? t('dueToday')
        : t('dueIn', { days: statement.daysToDue })
      : statement.status === 'overdue'
        ? t('overdue', { days: -statement.daysToDue })
        : t(statement.status)
  return (
    <span
      className={cn('inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', tone)}
    >
      {text}
    </span>
  )
}

/** The bill that matters now: the closed one still owed, else the open one. */
export function currentBill(card: WalletCard): StatementView | undefined {
  return (
    card.statements.find((s) => s.status === 'overdue' || s.status === 'due') ?? card.statements[0]
  )
}

/** Bills due soon and cards about to expire, each linking to its card. */
export function AlertList({ wallet }: { wallet: WalletDto }) {
  const t = useTranslations('finance.alert')
  const f = useFormat()
  if (wallet.alerts.length === 0) return null
  const cards = new Map(wallet.cards.map((c) => [c.id, c]))
  return (
    <ul className="space-y-2" aria-label={t('title')}>
      {wallet.alerts.map((alert: WalletAlertDto) => {
        const card = cards.get(alert.cardId)
        if (!card) return null
        const bill = alert.kind === 'bill_due' || alert.kind === 'bill_overdue'
        const danger = alert.kind === 'bill_overdue' || alert.kind === 'card_expired'
        const Icon = bill ? AlarmClock : ShieldAlert
        return (
          <li key={`${alert.kind}-${alert.cardId}-${alert.date}`}>
            <Link
              href={`/money/cards/${card.id}` as Route}
              className={cn(
                'flex min-h-14 items-center gap-3 rounded-2xl border px-3.5 py-2.5 active:opacity-80',
                danger ? 'border-danger/30 bg-danger/8' : 'border-warning/30 bg-warning/8',
              )}
            >
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full text-white',
                  danger ? 'bg-danger' : 'bg-warning',
                )}
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{cardLabel(card)}</span>
                <span className="block text-sm text-muted-foreground">
                  {t(alert.kind, {
                    days: Math.abs(alert.daysLeft),
                    date: f.day(alert.date),
                  })}
                </span>
              </span>
              {alert.amountMinor && (
                <span className="num shrink-0 font-bold">
                  {fmt(alert.amountMinor, wallet.currency)}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Thin progress bar for "month 2 of 10". */
export function InstallmentBar({ n, total }: { n: number; total: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-l1"
        style={{ width: `${Math.min(100, (n / total) * 100)}%` }}
      />
    </div>
  )
}
