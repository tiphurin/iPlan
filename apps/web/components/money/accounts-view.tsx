'use client'

import type { AccountKind, FinanceAccountDto, WalletDto } from '@iplan/contracts'
import { money, toDecimalString } from '@iplan/core'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/chip'
import { ColorSwatches } from '@/components/ui/color-swatches'
import { DateField } from '@/components/ui/date-fields'
import { Field, Input } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { ApiError } from '@/lib/api-error'
import { cn } from '@/lib/cn'
import { confirmDialog } from '@/lib/confirm'
import { fmt } from '@/lib/expenses'
import { useFinanceMutations, useWallet } from '@/lib/finance'
import { useFormat } from '@/lib/use-format'

const KINDS = ['bank', 'cash', 'ewallet', 'other'] as const

/**
 * Bank accounts, cash and e-wallets. A balance is the opening balance plus
 * salary and other income paid in, minus what was paid out of it (transfers,
 * card bills) since the opening day.
 */
export function AccountsView({
  initial,
  adding,
  editId,
}: {
  initial: WalletDto
  adding: boolean
  editId: string | null
}) {
  const t = useTranslations('finance')
  const f = useFormat()
  const { data: wallet } = useWallet(initial)
  const [editing, setEditing] = useState<FinanceAccountDto | 'new' | null>(() =>
    adding ? 'new' : (wallet.accounts.find((a) => a.id === editId) ?? null),
  )

  return (
    <div className="space-y-4 px-4">
      <p className="text-sm text-muted-foreground">{t('account.hint')}</p>
      <ul className="divide-y rounded-2xl border bg-card">
        {wallet.accounts.length === 0 && (
          <li className="px-4 py-3 text-sm text-muted-foreground">{t('account.empty')}</li>
        )}
        {wallet.accounts.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => setEditing(a)}
              className={cn(
                'flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-muted',
                a.archived && 'opacity-60',
              )}
            >
              <span
                className="size-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: a.color }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(`account.kind.${a.kind}`)}
                  {a.institution && ` · ${a.institution}`} ·{' '}
                  {t('account.since', { date: f.day(a.openingDate) })}
                </span>
              </span>
              <span
                className={cn('num font-semibold', BigInt(a.balanceMinor) < 0n && 'text-danger')}
              >
                {fmt(a.balanceMinor, wallet.currency)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button size="lg" variant="secondary" onClick={() => setEditing('new')}>
        <Plus aria-hidden className="size-5" />
        {t('account.add')}
      </Button>
      {editing && (
        <AccountSheet
          account={editing === 'new' ? undefined : editing}
          today={wallet.today}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function AccountSheet({
  account,
  today,
  onClose,
}: {
  account?: FinanceAccountDto | undefined
  today: string
  onClose: () => void
}) {
  const t = useTranslations()
  const { saveAccount, deleteAccount } = useFinanceMutations()
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'bank')
  const [color, setColor] = useState(account?.color ?? '#0e7490')
  const [archived, setArchived] = useState(account?.archived ?? false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (k: string) => String(form.get(k) ?? '').trim()
    saveAccount.mutate(
      {
        ...(account && { id: account.id }),
        input: {
          name: value('name'),
          kind,
          institution: value('institution') || null,
          color,
          openingBalance: value('openingBalance').replaceAll(',', '') || '0',
          openingDate: value('openingDate'),
          archived,
        },
      },
      {
        onSuccess: onClose,
        onError: (e) => setErrors(e instanceof ApiError ? e.fields : {}),
      },
    )
  }

  async function onDelete() {
    if (!account || !(await confirmDialog(t('finance.account.deleteConfirm'), { danger: true })))
      return
    await deleteAccount.mutateAsync(account.id)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={account ? t('finance.account.edit') : t('finance.account.add')}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Segmented
          label={t('finance.account.kindLabel')}
          value={kind}
          onChange={setKind}
          options={KINDS.map((k) => ({ value: k, label: t(`finance.account.kind.${k}`) }))}
        />
        <Field label={t('finance.account.name')} error={errors.name}>
          <Input
            noLeadingSpace
            name="name"
            maxLength={40}
            defaultValue={account?.name}
            placeholder={t('finance.account.namePlaceholder')}
          />
        </Field>
        <Field
          label={t('finance.account.institution')}
          hint={t('common.optional')}
          error={errors.institution}
        >
          <Input
            noLeadingSpace
            name="institution"
            maxLength={40}
            defaultValue={account?.institution ?? ''}
            placeholder="KBank, SCB, TrueMoney…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.account.opening')} error={errors.openingBalance}>
            <Input
              name="openingBalance"
              inputMode="decimal"
              className="font-semibold tabular-nums"
              defaultValue={
                account ? toDecimalString(money(BigInt(account.openingBalanceMinor), 'THB')) : ''
              }
              placeholder="0"
            />
          </Field>
          <Field label={t('finance.account.openingDate')} error={errors.openingDate}>
            <DateField
              name="openingDate"
              label={t('finance.account.openingDate')}
              defaultValue={account?.openingDate ?? today}
            />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{t('finance.account.openingHint')}</p>
        <Field label={t('finance.card.color')}>
          <ColorSwatches
            value={color}
            onChange={setColor}
            label={t('finance.card.color')}
            customLabel={t('finance.card.customColor')}
          />
        </Field>
        {account && (
          <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5">
            <span>{t('finance.account.archived')}</span>
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
          </label>
        )}
        <div className={cn('grid gap-2', account ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
          {account && (
            <Button
              variant="ghost"
              size="icon"
              className="size-12 text-danger"
              aria-label={t('common.delete')}
              onClick={onDelete}
            >
              <Trash2 aria-hidden className="size-5" />
            </Button>
          )}
          <Button type="submit" size="lg" disabled={saveAccount.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
