'use client'

import type { MonthDto, WalletDto } from '@iplan/contracts'
import { ChevronRight, Landmark, Plus } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { SectionTitle } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { fmt } from '@/lib/expenses'
import { CardFace } from './credit-card'
import { AlertList, METHOD_ICON, StatementPill, cardLabel, currentBill } from './wallet-parts'

/**
 * Top of the money page: what needs attention (bills, expiring cards), the
 * cards with their current bill, account balances, and this month's spending
 * split by how it was paid.
 */
export function WalletOverview({ wallet, month }: { wallet: WalletDto; month: MonthDto }) {
  const t = useTranslations('finance')
  const cur = wallet.currency
  const cards = wallet.cards.filter((c) => !c.archived)
  const accounts = wallet.accounts.filter((a) => !a.archived)
  const total = accounts.reduce((sum, a) => sum + BigInt(a.balanceMinor), 0n)

  // This month's one-off spending by payment: each card, then cash/transfer/other.
  const byPay = new Map<string, bigint>()
  for (const tx of month.transactions) {
    if (tx.kind === 'income') continue
    const key = tx.cardId ?? tx.paymentMethod ?? 'none'
    const amount = BigInt(tx.amountMinor) * (tx.kind === 'refund' ? -1n : 1n)
    byPay.set(key, (byPay.get(key) ?? 0n) + amount)
  }
  const cardById = new Map(wallet.cards.map((c) => [c.id, c]))
  const payRows = [...byPay.entries()]
    .filter(([, v]) => v > 0n)
    .sort((a, b) => (b[1] > a[1] ? 1 : -1))
  const maxPay = payRows[0]?.[1] ?? 1n

  return (
    <div className="space-y-5">
      <AlertList wallet={wallet} />

      <section>
        <SectionTitle
          action={
            <Link
              href="/money/cards"
              className="inline-flex min-h-11 items-center gap-0.5 px-1 text-sm font-medium text-primary"
            >
              {t('card.all')}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          }
        >
          {t('card.title')}
        </SectionTitle>
        <div className="scrollbar-none -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
          {cards.map((card) => {
            const bill = currentBill(card)
            return (
              <Link
                key={card.id}
                href={`/money/cards/${card.id}` as Route}
                className="w-[min(240px,70vw)] shrink-0 snap-start active:opacity-90"
              >
                <CardFace
                  card={card}
                  size="sm"
                  badge={card.supplementary ? t('card.supplementary') : undefined}
                />
                {bill && (
                  <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
                    <span className="num text-sm font-bold">
                      {fmt(bill.status === 'open' ? bill.totalMinor : bill.remainingMinor, cur)}
                    </span>
                    <StatementPill statement={bill} />
                  </div>
                )}
              </Link>
            )
          })}
          <Link
            href={'/money/cards?add=1' as Route}
            className="flex aspect-[1.586] w-[min(160px,45vw)] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-sm text-muted-foreground"
          >
            <Plus aria-hidden className="size-6" />
            {t('card.add')}
          </Link>
        </div>
      </section>

      <section>
        <SectionTitle
          action={
            <Link
              href="/money/accounts"
              className="inline-flex min-h-11 items-center gap-0.5 px-1 text-sm font-medium text-primary"
            >
              {t('account.manage')}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          }
        >
          {t('account.title')}
        </SectionTitle>
        {accounts.length === 0 ? (
          <Link
            href={'/money/accounts?add=1' as Route}
            className="flex min-h-14 items-center gap-3 rounded-2xl border border-dashed bg-card p-3.5 active:bg-muted"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-l1 text-white">
              <Landmark aria-hidden className="size-5" />
            </span>
            <span className="text-sm text-muted-foreground">{t('account.empty')}</span>
          </Link>
        ) : (
          <div className="rounded-2xl border bg-card">
            <div className="flex items-baseline justify-between border-b px-3.5 py-3">
              <span className="text-sm text-muted-foreground">{t('account.total')}</span>
              <span className={cn('num text-xl font-bold', total < 0n && 'text-danger')}>
                {fmt(total, cur)}
              </span>
            </div>
            <ul className="divide-y">
              {accounts.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/money/accounts?edit=${a.id}` as Route}
                    className="flex min-h-12 items-center gap-3 px-3.5 py-2 active:bg-muted"
                  >
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: a.color }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{a.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {a.institution ?? t(`account.kind.${a.kind}`)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'num font-semibold',
                        BigInt(a.balanceMinor) < 0n && 'text-danger',
                      )}
                    >
                      {fmt(a.balanceMinor, cur)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {payRows.length > 0 && (
        <section>
          <SectionTitle>{t('byPayment')}</SectionTitle>
          <ul className="space-y-3 rounded-2xl border bg-card px-3.5 py-3.5">
            {payRows.map(([key, value]) => {
              const card = cardById.get(key)
              const method = (['cash', 'transfer', 'card', 'other'] as const).find((m) => m === key)
              const Icon = METHOD_ICON[method ?? 'other']
              return (
                <li key={key}>
                  <div className="mb-1 flex items-center gap-2 text-sm">
                    {card ? (
                      <span
                        className="h-3.5 w-5 shrink-0 rounded-[3px]"
                        style={{ backgroundColor: card.color }}
                      />
                    ) : (
                      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {card ? cardLabel(card) : method ? t(`method.${method}`) : t('method.none')}
                    </span>
                    <span className="num font-semibold">{fmt(value, cur)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Number((value * 1000n) / maxPay) / 10}%`,
                        backgroundColor: card?.color ?? 'var(--l1)',
                      }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
