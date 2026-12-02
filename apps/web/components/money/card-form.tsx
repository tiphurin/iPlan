'use client'

import type { CreditCardDto, CreditCardInput } from '@iplan/contracts'
import { Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ColorSwatches } from '@/components/ui/color-swatches'
import { Field, Input, Select } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { ApiError } from '@/lib/api-error'
import { cn } from '@/lib/cn'
import { confirmDialog } from '@/lib/confirm'
import { useFinanceMutations } from '@/lib/finance'
import { CardFace } from './credit-card'

const NETWORKS = ['visa', 'mastercard', 'jcb', 'amex', 'unionpay'] as const
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

/**
 * Add or edit a card in a sheet, with a live preview. Only the last 4 digits
 * and the expiry are asked for; the full number and CVV are never stored.
 */
export function CardFormSheet({
  open,
  card,
  thisYear,
  onClose,
  onDeleted,
}: {
  open: boolean
  card?: CreditCardDto | undefined
  thisYear: number
  onClose: () => void
  onDeleted?: () => void
}) {
  const t = useTranslations()
  const { saveCard, deleteCard } = useFinanceMutations()
  const [draft, setDraft] = useState<CreditCardInput>(() => ({
    issuer: card?.issuer ?? '',
    name: card?.name ?? '',
    holderName: card?.holderName ?? '',
    network: card?.network ?? 'visa',
    last4: card?.last4 ?? '',
    expMonth: card?.expMonth ?? null,
    expYear: card?.expYear ?? null,
    statementDay: card?.statementDay ?? 15,
    dueDay: card?.dueDay ?? 5,
    supplementary: card?.supplementary ?? false,
    color: card?.color ?? '#1e293b',
    archived: card?.archived ?? false,
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const set = <K extends keyof CreditCardInput>(key: K, value: CreditCardInput[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))
  const years = Array.from({ length: 12 }, (_, i) => thisYear - 2 + i)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const input: CreditCardInput = {
      ...draft,
      holderName: draft.holderName?.trim() || null,
      last4: draft.last4?.trim() || null,
    }
    saveCard.mutate(
      { ...(card && { id: card.id }), input },
      {
        onSuccess: () => {
          setErrors({})
          onClose()
        },
        onError: (e) => {
          setErrors(e instanceof ApiError ? e.fields : {})
          setFormError(t(`errors.${e instanceof ApiError ? e.code : 'INTERNAL'}`))
        },
      },
    )
  }

  async function onDelete() {
    if (!card || !(await confirmDialog(t('finance.card.deleteConfirm'), { danger: true }))) return
    await deleteCard.mutateAsync(card.id)
    onDeleted?.()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={card ? t('finance.card.edit') : t('finance.card.add')}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <CardFace
          card={{
            ...draft,
            issuer: draft.issuer || t('finance.card.issuer'),
            name: draft.name || t('finance.card.name'),
            holderName: draft.holderName || null,
            network: draft.network ?? null,
            last4: draft.last4 || null,
            expMonth: draft.expMonth ?? null,
            expYear: draft.expYear ?? null,
            supplementary: draft.supplementary ?? false,
          }}
          badge={draft.supplementary ? t('finance.card.supplementary') : undefined}
          className="mx-auto max-w-sm"
        />
        {formError && (
          <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {formError}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.card.issuer')} error={errors.issuer}>
            <Input
              noLeadingSpace
              value={draft.issuer}
              maxLength={30}
              placeholder="UOB, KBank…"
              onChange={(e) => set('issuer', e.target.value)}
            />
          </Field>
          <Field label={t('finance.card.name')} error={errors.name}>
            <Input
              noLeadingSpace
              value={draft.name}
              maxLength={40}
              placeholder="Platinum"
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
        </div>
        <Field label={t('finance.card.holder')} error={errors.holderName}>
          <Input
            noLeadingSpace
            value={draft.holderName ?? ''}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => set('holderName', e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.card.last4')} hint={t('common.optional')} error={errors.last4}>
            <Input
              value={draft.last4 ?? ''}
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              placeholder="1234"
              className="font-mono tracking-widest"
              onChange={(e) => set('last4', e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </Field>
          <Field label={t('finance.card.network')}>
            <Select
              value={draft.network ?? ''}
              onChange={(e) =>
                set('network', (e.target.value || null) as CreditCardInput['network'])
              }
            >
              {NETWORKS.map((n) => (
                <option key={n} value={n}>
                  {n.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{t('finance.card.safety')}</p>
        <Field
          label={t('finance.card.expiry')}
          hint={t('common.optional')}
          error={errors.expMonth ?? errors.expYear}
        >
          <div className="grid grid-cols-2 gap-3">
            <Select
              aria-label={t('finance.card.expMonth')}
              value={draft.expMonth ?? ''}
              onChange={(e) => set('expMonth', e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{t('finance.card.expMonth')}</option>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {String(m).padStart(2, '0')}
                </option>
              ))}
            </Select>
            <Select
              aria-label={t('finance.card.expYear')}
              value={draft.expYear ?? ''}
              onChange={(e) => set('expYear', e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{t('finance.card.expYear')}</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.card.statementDay')} error={errors.statementDay}>
            <Select
              value={draft.statementDay}
              onChange={(e) => set('statementDay', Number(e.target.value))}
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {t('finance.card.everyDay', { day: d })}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('finance.card.dueDay')} error={errors.dueDay}>
            <Select value={draft.dueDay} onChange={(e) => set('dueDay', Number(e.target.value))}>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {t('finance.card.everyDay', { day: d })}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5">
          <span>
            <span className="block">{t('finance.card.supplementary')}</span>
            <span className="block text-xs text-muted-foreground">
              {t('finance.card.supplementaryHint')}
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={draft.supplementary ?? false}
            onChange={(e) => set('supplementary', e.target.checked)}
          />
        </label>
        <Field label={t('finance.card.color')}>
          <ColorSwatches
            value={draft.color}
            onChange={(c) => set('color', c)}
            label={t('finance.card.color')}
            customLabel={t('finance.card.customColor')}
          />
        </Field>
        {card && (
          <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5">
            <span>
              <span className="block">{t('finance.card.archived')}</span>
              <span className="block text-xs text-muted-foreground">
                {t('finance.card.archivedHint')}
              </span>
            </span>
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={draft.archived ?? false}
              onChange={(e) => set('archived', e.target.checked)}
            />
          </label>
        )}
        <div className={cn('grid gap-2', card ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
          {card && (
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
          <Button type="submit" size="lg" disabled={saveCard.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
