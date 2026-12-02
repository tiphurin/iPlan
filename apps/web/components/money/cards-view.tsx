'use client'

import type { WalletDto } from '@iplan/contracts'
import { Plus } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { SectionTitle } from '@/components/ui/card'
import { fmt } from '@/lib/expenses'
import { useWallet } from '@/lib/finance'
import { useFormat } from '@/lib/use-format'
import { CardFormSheet } from './card-form'
import { CardFace } from './credit-card'
import { AlertList, StatementPill, currentBill } from './wallet-parts'

/** Every card, grouped by bank, with the bill that matters now. */
export function CardsView({ initial, adding }: { initial: WalletDto; adding: boolean }) {
  const t = useTranslations('finance')
  const f = useFormat()
  const { data: wallet } = useWallet(initial)
  const [add, setAdd] = useState(adding)
  const active = wallet.cards.filter((c) => !c.archived)
  const archived = wallet.cards.filter((c) => c.archived)
  const issuers = [...new Set(active.map((c) => c.issuer))]

  const tile = (card: WalletDto['cards'][number]) => {
    const bill = currentBill(card)
    return (
      <li key={card.id}>
        <Link href={`/money/cards/${card.id}` as Route} className="block active:opacity-90">
          <CardFace card={card} badge={card.supplementary ? t('card.supplementary') : undefined} />
          {bill && (
            <div className="mt-2 flex items-center justify-between gap-2 px-1">
              <span className="text-sm text-muted-foreground">
                {bill.status === 'open'
                  ? t('bill.soFarShort')
                  : t('bill.dueOn', { date: f.day(bill.due) })}{' '}
                <span className="num font-bold text-foreground">
                  {fmt(
                    bill.status === 'open' ? bill.totalMinor : bill.remainingMinor,
                    wallet.currency,
                  )}
                </span>
              </span>
              <StatementPill statement={bill} />
            </div>
          )}
        </Link>
      </li>
    )
  }

  return (
    <div className="space-y-5 px-4">
      <AlertList wallet={wallet} />
      {active.length === 0 && (
        <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-muted-foreground">
          {t('card.empty')}
        </p>
      )}
      {issuers.map((issuer) => (
        <section key={issuer}>
          <SectionTitle>{issuer}</SectionTitle>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {active.filter((c) => c.issuer === issuer).map(tile)}
          </ul>
        </section>
      ))}
      <Button size="lg" variant="secondary" onClick={() => setAdd(true)}>
        <Plus aria-hidden className="size-5" />
        {t('card.add')}
      </Button>
      {archived.length > 0 && (
        <section className="opacity-70">
          <SectionTitle>{t('card.archivedList')}</SectionTitle>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{archived.map(tile)}</ul>
        </section>
      )}
      {add && (
        <CardFormSheet
          open
          thisYear={Number(wallet.today.slice(0, 4))}
          onClose={() => setAdd(false)}
        />
      )}
    </div>
  )
}
