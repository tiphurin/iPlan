'use client'

import type { WalletDto } from '@iplan/contracts'
import { money, toDecimalString } from '@iplan/core'
import { formatMonth } from '@iplan/i18n'
import { CalendarClock, CheckCircle2, Pencil, Repeat, Trash2 } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { SectionTitle } from '@/components/ui/card'
import { DateField } from '@/components/ui/date-fields'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { ApiError } from '@/lib/api-error'
import { cn } from '@/lib/cn'
import { confirmDialog } from '@/lib/confirm'
import { fmt } from '@/lib/expenses'
import { useFinanceMutations, useWallet } from '@/lib/finance'
import { useFormat } from '@/lib/use-format'
import { CardFormSheet } from './card-form'
import { CardFace } from './credit-card'
import { InstallmentBar, type StatementView, StatementPill } from './wallet-parts'

/** One card: its bills (pay and see payments), installments on it, expiry. */
export function CardDetail({ cardId, initial }: { cardId: string; initial: WalletDto }) {
  const t = useTranslations('finance')
  const f = useFormat()
  const router = useRouter()
  const { data: wallet } = useWallet(initial)
  const { deleteCardPayment } = useFinanceMutations()
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState<StatementView | null>(null)
  const card = wallet.cards.find((c) => c.id === cardId)
  if (!card) return <p className="px-4 text-muted-foreground">{t('card.gone')}</p>
  const cur = wallet.currency
  const accounts = new Map(wallet.accounts.map((a) => [a.id, a]))

  return (
    <div className="space-y-5 px-4 md:grid md:grid-cols-2 md:items-start md:gap-6 md:space-y-0">
      <div className="space-y-4">
        <CardFace
          card={card}
          badge={card.supplementary ? t('card.supplementary') : undefined}
          className="mx-auto max-w-sm"
        />
        <dl className="grid grid-cols-3 gap-2 text-center">
          {(
            [
              ['card.statementDay', t('card.everyDay', { day: card.statementDay })],
              ['card.dueDay', t('card.everyDay', { day: card.dueDay })],
              [
                'card.expiry',
                card.expiresInDays === null
                  ? '—'
                  : card.expiresInDays < 0
                    ? t('card.expired')
                    : `${String(card.expMonth).padStart(2, '0')}/${card.expYear}`,
              ],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="rounded-2xl border bg-card px-2 py-2.5">
              <dt className="text-xs text-muted-foreground">{t(key)}</dt>
              <dd
                className={cn(
                  'num font-semibold',
                  key === 'card.expiry' &&
                    card.expiresInDays !== null &&
                    card.expiresInDays <= 60 &&
                    'text-warning',
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <Button variant="secondary" size="lg" onClick={() => setEditing(true)}>
          <Pencil aria-hidden className="size-4" />
          {t('card.edit')}
        </Button>

        <section>
          <SectionTitle
            action={
              <Link
                href={'/money/rules' as Route}
                className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary"
              >
                {t('card.manageRecurring')}
              </Link>
            }
          >
            {t('card.recurring')}
          </SectionTitle>
          {card.recurring.length === 0 ? (
            <p className="rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
              {t('card.noRecurring')}
            </p>
          ) : (
            <ul className="divide-y rounded-2xl border bg-card">
              {card.recurring.map((r) => (
                <li key={r.ruleId} className="space-y-1.5 px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Repeat aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                    <span className="num font-semibold">{fmt(r.amountMinor, cur)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.dayOfMonth && t('card.everyDay', { day: r.dayOfMonth })}
                    {r.n !== null &&
                      r.total !== null &&
                      ` · ${t('rule.progress', { n: r.n, total: r.total })}`}
                    {r.endMonth &&
                      ` · ${t('rule.until', { month: formatMonth(r.endMonth, { locale: f.locale }) })}`}
                  </p>
                  {r.n !== null && r.total !== null && <InstallmentBar n={r.n} total={r.total} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <SectionTitle>{t('bill.title')}</SectionTitle>
        <ul className="space-y-3">
          {card.statements.map((s) =>
            // Nothing owed and nothing paid: one short line, not a whole card.
            (s.status === 'nothing' || s.status === 'before') && s.payments.length === 0 ? (
              <li
                key={s.closing}
                className="flex min-h-11 items-center justify-between gap-2 rounded-2xl border border-dashed px-3.5 py-2 text-sm text-muted-foreground"
              >
                <span className="min-w-0 truncate">
                  {t('bill.cycle', { from: f.day(s.from), to: f.day(s.closing) })}
                </span>
                <StatementPill statement={s} />
              </li>
            ) : (
              <li key={s.closing} className="rounded-2xl border bg-card px-3.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {t('bill.cycle', { from: f.day(s.from), to: f.day(s.closing) })}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarClock aria-hidden className="size-3.5" />
                      {t('bill.dueOn', { date: f.day(s.due) })}
                    </p>
                  </div>
                  <StatementPill statement={s} />
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {s.status === 'open' ? t('bill.soFar') : t('bill.total')}
                    </p>
                    <p className="num text-2xl font-bold">{fmt(s.totalMinor, cur)}</p>
                    {BigInt(s.paidMinor) > 0n && s.status !== 'paid' && (
                      <p className="text-xs text-muted-foreground">
                        {t('bill.paidSoFar', { amount: fmt(s.paidMinor, cur) })} ·{' '}
                        {t('bill.left', { amount: fmt(s.remainingMinor, cur) })}
                      </p>
                    )}
                  </div>
                  {(s.status === 'due' || s.status === 'overdue') && (
                    <Button onClick={() => setPaying(s)}>
                      <CheckCircle2 aria-hidden className="size-4" />
                      {t('bill.pay')}
                    </Button>
                  )}
                </div>
                {s.payments.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t pt-2">
                    {s.payments.map((p) => (
                      <li key={p.id} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 aria-hidden className="size-4 shrink-0 text-success" />
                        <span className="min-w-0 flex-1 truncate">
                          {f.day(p.paidOn)}
                          {p.fromAccountId &&
                            ` · ${t('bill.from', { account: accounts.get(p.fromAccountId)?.name ?? '—' })}`}
                        </span>
                        <span className="num">{fmt(p.amountMinor, cur)}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-danger"
                          aria-label={t('bill.undo')}
                          onClick={async () =>
                            (await confirmDialog(t('bill.undoConfirm'), { danger: true })) &&
                            deleteCardPayment.mutate(p.id)
                          }
                        >
                          <Trash2 aria-hidden className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ),
          )}
        </ul>
      </section>

      {editing && (
        <CardFormSheet
          open
          card={card}
          thisYear={Number(wallet.today.slice(0, 4))}
          onClose={() => setEditing(false)}
          onDeleted={() => router.push('/money/cards')}
        />
      )}
      {paying && (
        <PaySheet
          cardId={card.id}
          statement={paying}
          wallet={wallet}
          onClose={() => setPaying(null)}
        />
      )}
    </div>
  )
}

/** "Mark the bill paid": how much, on what day, from which account. */
function PaySheet({
  cardId,
  statement,
  wallet,
  onClose,
}: {
  cardId: string
  statement: StatementView
  wallet: WalletDto
  onClose: () => void
}) {
  const t = useTranslations()
  const f = useFormat()
  const { payCard } = useFinanceMutations()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const accounts = wallet.accounts.filter((a) => !a.archived)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (k: string) => String(form.get(k) ?? '').trim()
    payCard.mutate(
      {
        cardId,
        input: {
          statementDate: statement.closing,
          amount: value('amount').replaceAll(',', ''),
          paidOn: value('paidOn'),
          fromAccountId: value('fromAccountId') || null,
          note: value('note') || null,
        },
      },
      {
        onSuccess: onClose,
        onError: (e) => setErrors(e instanceof ApiError ? e.fields : {}),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('finance.bill.payTitle')}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <p className="text-sm text-muted-foreground">
          {t('finance.bill.cycle', { from: f.day(statement.from), to: f.day(statement.closing) })}
          {' · '}
          {t('finance.bill.dueOn', { date: f.day(statement.due) })}
        </p>
        <Field label={t('finance.bill.amount')} error={errors.amount}>
          <Input
            name="amount"
            inputMode="decimal"
            className="text-lg font-semibold tabular-nums"
            defaultValue={toDecimalString(money(BigInt(statement.remainingMinor), wallet.currency))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.bill.paidOn')} error={errors.paidOn}>
            <DateField name="paidOn" label={t('finance.bill.paidOn')} defaultValue={wallet.today} />
          </Field>
          <Field label={t('finance.bill.fromAccount')} error={errors.fromAccountId}>
            <Select name="fromAccountId" defaultValue={accounts[0]?.id ?? ''}>
              <option value="">{t('finance.rule.none')}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('finance.tx.note')} hint={t('common.optional')}>
          <Textarea name="note" rows={2} maxLength={200} />
        </Field>
        <Button type="submit" size="lg" disabled={payCard.isPending}>
          {t('finance.bill.markPaid')}
        </Button>
      </form>
    </Sheet>
  )
}
