'use client'

import {
  ExpenseCategory,
  type ExpenseDto,
  type ExpenseInput,
  POOL_ID,
  type SplitMode,
  type TripDetailDto,
  type TripItemDto,
} from '@iplan/contracts'
import { convertMoney, money, parseMoney, toDecimalString } from '@iplan/core'
import { Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { type FormEvent, useRef, useState } from 'react'
import { Attachments } from '@/components/attachments'
import { CATEGORY_COLORS } from '@/components/charts/donut'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { ApiError } from '@/lib/api-error'
import { cn } from '@/lib/cn'
import { goBack } from '@/lib/history'
import { type Country, countryOfMode, countryOfZone, modesFor } from '@/lib/lines'
import { awayZone } from '@/lib/time-zones'
import { fmt, useExpenseMutations } from '@/lib/expenses'
import { tripDays } from '@/lib/trip-dates'
import { CountryChips } from './country-chips'
import { ExpensePlaceField } from './expense-place-field'
import { useFormat } from '@/lib/use-format'
import { confirmDialog } from '@/lib/confirm'
import { useUnsavedChanges } from '@/lib/unsaved'

const tryParse = (value: string, currency: string) => {
  try {
    return parseMoney(value || '0', currency).amount
  } catch {
    return null
  }
}

export function ExpenseForm({
  trip,
  items,
  expense,
  defaultDay,
  defaultItemId,
  defaultCurrency,
  defaultCategory,
  defaultSubcategory,
  returnTo,
  poolLeftMinor,
}: {
  trip: TripDetailDto
  items: TripItemDto[]
  expense?: ExpenseDto
  defaultDay: string
  defaultItemId?: string | undefined
  defaultCurrency?: string | undefined
  defaultCategory?: ExpenseCategory | undefined
  defaultSubcategory?: string | undefined
  /** Where to go after saving (e.g. back to the place). Defaults to the expense list. */
  returnTo?: string | undefined
  /** Money left in the pool (base minor units); the pool can only pay what it holds. */
  poolLeftMinor: string
}) {
  const t = useTranslations()
  const f = useFormat()
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  // Warn before leaving with unsaved edits; saving or deleting clears it first.
  const { markSaved } = useUnsavedChanges(formRef)
  const { save, remove } = useExpenseMutations(trip.id)
  const base = trip.baseCurrency
  const members = trip.members
  const decimal = (minor: string, code: string) => toDecimalString(money(BigInt(minor), code))
  const memberIds = new Set(members.map((m) => m.userId))
  // People on this expense who have since left the trip: their part is kept as it was.
  const former = (expense?.shares ?? []).filter((s) => !memberIds.has(s.userId))
  const formerIds = new Set(former.map((s) => s.userId))
  const formerPayer =
    expense && expense.paidBy !== POOL_ID && !memberIds.has(expense.paidBy)
      ? { id: expense.paidBy }
      : null
  const formerPercent = (share: ExpenseDto['shares'][number]) => {
    if (typeof share.percentBp === 'number') return String(share.percentBp / 100)
    const whole = expense ? BigInt(expense.amountMinor) : 0n
    return whole > 0n ? String(Number((BigInt(share.amountMinor) * 10_000n) / whole) / 100) : '0'
  }

  const [currency, setCurrency] = useState(expense?.currency ?? defaultCurrency ?? base)
  const [amount, setAmount] = useState(
    expense ? decimal(expense.amountMinor, expense.currency) : '',
  )
  const [rate, setRate] = useState(expense?.fxRate ?? trip.fxRates[currency] ?? '')
  const [payer, setPayer] = useState(expense?.paidBy ?? members[0]?.userId ?? POOL_ID)
  // "No split": one person pays and owes it all (saved as an equal split with only them).
  const [mode, setMode] = useState<SplitMode | 'none'>(
    expense?.splitMode === 'equal' &&
      expense.shares.length === 1 &&
      expense.shares[0]?.userId === expense.paidBy &&
      expense.paidBy !== POOL_ID
      ? 'none'
      : (expense?.splitMode ?? 'equal'),
  )
  const [category, setCategory] = useState<ExpenseCategory>(
    expense?.category ?? defaultCategory ?? 'food',
  )
  const [subcategory, setSubcategory] = useState<string | null>(
    expense?.subcategory ?? defaultSubcategory ?? null,
  )
  // "Other" says what it was in its own words (saved as the subcategory).
  const [otherText, setOtherText] = useState(
    expense?.category === 'other' ? (expense.subcategory ?? '') : '',
  )
  const [day, setDay] = useState(expense?.dayDate ?? defaultDay)
  const [itemId, setItemId] = useState(expense?.itemId ?? defaultItemId ?? '')
  const [place, setPlace] = useState(expense?.place ?? '')
  // Transport kinds follow the country: the linked place's, else where the trip goes.
  const [pickedCountry, setPickedCountry] = useState<Country | undefined>(
    countryOfMode(expense?.subcategory ?? defaultSubcategory),
  )
  const country =
    pickedCountry ??
    countryOfZone(
      items.find((i) => i.id === itemId)?.timeZone ??
        awayZone(items, trip.homeTimeZone) ??
        trip.homeTimeZone,
    )
  const [participants, setParticipants] = useState<string[]>(
    expense?.splitMode === 'equal'
      ? expense.shares.map((s) => s.userId)
      : [...members.map((m) => m.userId), ...formerIds],
  )
  const [exact, setExact] = useState<Record<string, string>>(
    Object.fromEntries(
      members
        .map((m) => {
          const share =
            expense?.splitMode === 'exact'
              ? expense.shares.find((s) => s.userId === m.userId)
              : undefined
          return [m.userId, share ? decimal(share.amountMinor, expense?.currency ?? base) : '']
        })
        .concat(former.map((s) => [s.userId, decimal(s.amountMinor, expense?.currency ?? base)])),
    ),
  )
  const [percent, setPercent] = useState<Record<string, string>>(
    Object.fromEntries(
      members
        .map((m) => {
          const share =
            expense?.splitMode === 'percent'
              ? expense.shares.find((s) => s.userId === m.userId)
              : undefined
          return [
            m.userId,
            typeof share?.percentBp === 'number' ? String(share.percentBp / 100) : '',
          ]
        })
        .concat(former.map((s) => [s.userId, formerPercent(s)])),
    ),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const total = tryParse(amount, currency)
  const effectiveRate = currency === base ? '1' : rate
  let converted: string | null = null
  if (total !== null && total > 0n && currency !== base && /^\d+(\.\d+)?$/.test(effectiveRate)) {
    converted = fmt(
      convertMoney(money(total, currency), { from: currency, to: base, rate: effectiveRate })
        .amount,
      base,
    )
  }
  // What the pool can pay for this cost: what is left, plus this cost if the pool already paid it.
  const poolAvailable =
    BigInt(poolLeftMinor) + (expense?.paidBy === POOL_ID ? BigInt(expense.baseAmountMinor) : 0n)
  let baseMinor: bigint | null = null
  if (total !== null && total > 0n) {
    baseMinor =
      currency === base
        ? total
        : /^\d+(\.\d+)?$/.test(effectiveRate)
          ? convertMoney(money(total, currency), { from: currency, to: base, rate: effectiveRate })
              .amount
          : null
  }
  const poolShort = payer === POOL_ID && baseMinor !== null && baseMinor > poolAvailable
  const exactSum = Object.values(exact).reduce((sum, v) => sum + (tryParse(v, currency) ?? 0n), 0n)
  const percentSum = Object.values(percent).reduce((sum, v) => sum + (Number(v) || 0), 0)
  const currencies = [...new Set([base, ...Object.keys(trip.fxRates), currency])]
  // Place search ranks results near that day's plan (else anywhere).
  const dayPin = items.find((i) => i.dayDate === day && i.details.lat !== undefined)?.details
  const near =
    dayPin?.lat !== undefined && dayPin.lng !== undefined
      ? { lat: dayPin.lat, lng: dayPin.lng }
      : undefined

  function changeCurrency(code: string) {
    setCurrency(code)
    setRate(trip.fxRates[code] ?? '')
  }

  function presetPercent(values: number[]) {
    setPercent((current) => ({
      ...current,
      ...Object.fromEntries(members.map((m, i) => [m.userId, String(values[i] ?? 0)])),
    }))
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const split: ExpenseInput['split'] =
      mode === 'none'
        ? { mode: 'equal', participants: [payer] }
        : mode === 'equal'
          ? { mode, participants }
          : mode === 'exact'
            ? {
                mode,
                shares: Object.fromEntries(Object.entries(exact).filter(([, v]) => v.trim())),
              }
            : {
                mode,
                shares: Object.fromEntries(
                  Object.entries(percent)
                    .filter(([, v]) => v.trim())
                    .map(([k, v]) => [k, Number(v)]),
                ),
              }
    const input: ExpenseInput = {
      title: String(form.get('title') ?? ''),
      amount: amount.replaceAll(',', ''),
      currency,
      ...(currency !== base && rate ? { fxRate: rate } : {}),
      paidBy: payer,
      category,
      subcategory:
        category === 'transport'
          ? subcategory
          : category === 'other'
            ? otherText.trim() || null
            : null,
      dayDate: day,
      itemId: itemId || null,
      // A linked plan item is the place; a typed one only counts without a link.
      place: itemId ? null : place.trim() || null,
      note: String(form.get('note') ?? '').trim() || null,
      split,
    }
    setErrors({})
    setFormError(null)
    try {
      await save.mutateAsync(expense ? { id: expense.id, input } : { input })
      // Came from a place or the list: go back there (scroll kept).
      markSaved()
      goBack(router, returnTo ?? `/trips/${trip.id}/expenses`)
      router.refresh()
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields)
        setFormError(t(`errors.${error.code}`))
      } else setFormError(t('errors.INTERNAL'))
    }
  }

  async function onDelete() {
    if (!expense || !(await confirmDialog(t('common.confirmDelete'), { danger: true }))) return
    try {
      await remove.mutateAsync(expense.id)
      // Back to where it was opened from (the place's sheet or the list).
      markSaved()
      goBack(router, returnTo ?? `/trips/${trip.id}/expenses`)
      router.refresh()
    } catch (error) {
      setFormError(t(`errors.${error instanceof ApiError ? error.code : 'INTERNAL'}`))
    }
  }

  const remaining = total === null ? null : total - exactSum

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4 px-4" noValidate>
      {formError && (
        <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
          {formError}
        </p>
      )}
      <Field label={t('expenses.form.title')} error={errors.title}>
        <Input
          noLeadingSpace
          name="title"
          required
          maxLength={120}
          defaultValue={expense?.title}
          autoComplete="off"
        />
      </Field>

      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Field label={t('expenses.form.amount')} error={errors.amount}>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-lg font-semibold tabular-nums"
          />
        </Field>
        <Field label={t('expenses.form.currency')}>
          <Select value={currency} onChange={(e) => changeCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </div>
      {currency !== base && (
        <Field label={t('expenses.form.rate', { code: currency, base })} error={errors.fxRate}>
          <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
      )}
      {converted && (
        <p className="-mt-2 text-sm text-muted-foreground">
          {t('expenses.form.converted', { amount: converted })}
        </p>
      )}

      <Field label={t('expenses.form.paidBy')} error={errors.paidBy}>
        <Select
          name="paidBy"
          value={payer}
          onChange={(e) => {
            setPayer(e.target.value)
            // The pool can't keep a cost to itself: fall back to splitting equally.
            if (e.target.value === POOL_ID && mode === 'none') setMode('equal')
          }}
        >
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
          {formerPayer && <option value={formerPayer.id}>{t('expenses.form.formerMember')}</option>}
          <option value={POOL_ID} disabled={poolAvailable <= 0n && payer !== POOL_ID}>
            {t('expenses.form.poolLeft', {
              amount: fmt(poolAvailable > 0n ? poolAvailable : 0n, base),
            })}
          </option>
        </Select>
      </Field>
      {poolShort && (
        <p role="alert" className="rounded-xl bg-warning/10 px-3 py-2 text-sm">
          {t('expenses.form.poolShort', {
            left: fmt(poolAvailable > 0n ? poolAvailable : 0n, base),
            amount: fmt(baseMinor ?? 0n, base),
          })}
        </p>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium">{t('expenses.form.split')}</legend>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
          {(['equal', 'exact', 'percent', 'none'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={m === 'none' && payer === POOL_ID}
              onClick={() => setMode(m)}
              className={cn(
                'min-h-11 rounded-lg px-1 text-sm font-medium disabled:opacity-40',
                mode === m ? 'seg-on' : 'text-muted-foreground',
              )}
            >
              {t(`expenses.form.${m}`)}
            </button>
          ))}
        </div>

        {mode === 'none' && (
          <p className="rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
            {t('expenses.form.noneHint', {
              name: members.find((m) => m.userId === payer)?.name ?? '',
            })}
          </p>
        )}

        {mode !== 'none' && (
          <ul className="divide-y rounded-2xl border bg-card">
            {members.map((m) => (
              <li key={m.userId} className="flex min-h-12 items-center gap-3 px-4 py-1.5">
                {mode === 'equal' ? (
                  <label className="flex flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--primary)]"
                      checked={participants.includes(m.userId)}
                      onChange={(e) =>
                        setParticipants((list) =>
                          e.target.checked
                            ? [...list, m.userId]
                            : list.filter((id) => id !== m.userId),
                        )
                      }
                    />
                    <span className="flex-1">{m.name}</span>
                    {participants.includes(m.userId) &&
                      total !== null &&
                      participants.length > 0 && (
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {fmt(total / BigInt(participants.length), currency)}
                        </span>
                      )}
                  </label>
                ) : (
                  <>
                    <span className="flex-1">{m.name}</span>
                    <Input
                      aria-label={m.name}
                      inputMode="decimal"
                      className="w-28 text-right tabular-nums"
                      value={(mode === 'exact' ? exact : percent)[m.userId] ?? ''}
                      onChange={(e) =>
                        (mode === 'exact' ? setExact : setPercent)((v) => ({
                          ...v,
                          [m.userId]: e.target.value,
                        }))
                      }
                    />
                    <span className="w-8 text-sm text-muted-foreground">
                      {mode === 'percent' ? '%' : currency}
                    </span>
                  </>
                )}
              </li>
            ))}
            {former.map((s) => {
              const shown =
                mode === 'equal'
                  ? participants.includes(s.userId) && total !== null && participants.length > 0
                    ? fmt(total / BigInt(participants.length), currency)
                    : null
                  : mode === 'exact'
                    ? `${exact[s.userId] ?? ''} ${currency}`
                    : `${percent[s.userId] ?? ''}%`
              return (
                <li
                  key={s.userId}
                  className="flex min-h-12 items-center gap-3 px-4 py-1.5 text-muted-foreground"
                >
                  <span className="flex-1">{t('expenses.form.formerMember')}</span>
                  {shown && <span className="text-sm tabular-nums">{shown}</span>}
                </li>
              )
            })}
          </ul>
        )}
        {former.length > 0 && (
          <p className="text-xs text-muted-foreground">{t('expenses.form.formerHint')}</p>
        )}
        {mode === 'exact' && remaining !== null && remaining !== 0n && (
          <p className={cn('text-sm', remaining < 0n ? 'text-danger' : 'text-muted-foreground')}>
            {remaining > 0n
              ? t('expenses.form.remaining', { amount: fmt(remaining, currency) })
              : t('expenses.form.over', { amount: fmt(-remaining, currency) })}
          </p>
        )}
        {mode === 'percent' && (
          <div className="flex flex-wrap items-center gap-2">
            {members.length === 2 &&
              [
                [50, 50],
                [60, 40],
                [70, 30],
              ].map((preset) => (
                <Button
                  key={preset.join()}
                  variant="secondary"
                  onClick={() => presetPercent(preset)}
                >
                  {preset.join('/')}
                </Button>
              ))}
            <span
              className={cn('ml-auto text-sm tabular-nums', percentSum !== 100 && 'text-danger')}
            >
              {percentSum}%
            </span>
          </div>
        )}
        {errors.split && <p className="text-sm text-danger">{errors.split}</p>}
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t('expenses.form.category')}</legend>
        <div className="flex flex-wrap gap-2">
          {ExpenseCategory.options.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                'flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm',
                category === c ? 'border-primary bg-primary/10 font-medium' : 'bg-card',
              )}
            >
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[c] }}
              />
              {t(`expenses.categories.${c}`)}
            </button>
          ))}
        </div>
        {category === 'transport' && (
          <div className="mt-3">
            <p className="mb-1.5 text-sm text-muted-foreground">{t('lines.country')}</p>
            <CountryChips
              value={country}
              onChange={(c) => {
                setPickedCountry(c)
                const own = countryOfMode(subcategory)
                if (own && own !== c) setSubcategory(null)
              }}
            />
            <p className="mt-3 mb-1.5 text-sm text-muted-foreground">{t('lines.how')}</p>
            <div className="flex flex-wrap gap-2">
              {modesFor(country)
                .filter((m) => m.mode && m.mode !== 'walk')
                .map((m) => (
                  <button
                    key={m.line}
                    type="button"
                    aria-pressed={subcategory === m.mode}
                    onClick={() => setSubcategory(subcategory === m.mode ? null : (m.mode ?? null))}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm',
                      subcategory === m.mode ? 'chip-on' : 'bg-card',
                    )}
                  >
                    <span aria-hidden>{m.emoji}</span>
                    {t(`lines.${m.label}`)}
                  </button>
                ))}
            </div>
          </div>
        )}
        {category === 'other' && (
          <Input
            name="otherText"
            className="mt-3"
            value={otherText}
            maxLength={30}
            noLeadingSpace
            aria-label={t('expenses.form.otherText')}
            placeholder={t('expenses.form.otherPlaceholder')}
            onChange={(e) => setOtherText(e.target.value)}
          />
        )}
      </fieldset>

      <Field label={t('expenses.form.day')} error={errors.dayDate}>
        <Select value={day} onChange={(e) => setDay(e.target.value)}>
          {tripDays(trip.startDate, trip.endDate).map((d) => (
            <option key={d} value={d}>
              {f.day(d)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={t('expenses.form.place')}
        hint={t('common.optional')}
        error={errors.itemId ?? errors.place}
      >
        <ExpensePlaceField
          items={items}
          day={day}
          itemId={itemId}
          place={place}
          near={near}
          onLink={(item) => {
            setItemId(item?.id ?? '')
            // Linking a plan item moves the expense to that item's day.
            if (item) {
              setDay(item.dayDate)
              setPlace('')
            }
          }}
          onPlace={setPlace}
        />
      </Field>

      <Field label={t('expenses.form.note')} hint={t('common.optional')}>
        <Textarea name="note" rows={2} maxLength={500} defaultValue={expense?.note ?? ''} />
      </Field>

      {expense ? (
        <Attachments entityType="expense" entityId={expense.id} canEdit kind="slip" />
      ) : (
        <p className="text-sm text-muted-foreground">{t('attachments.saveFirst')}</p>
      )}

      <Button type="submit" size="lg" disabled={save.isPending || poolShort}>
        {t('common.save')}
      </Button>
      {expense && (
        <Button
          variant="ghost"
          size="lg"
          className="text-danger"
          onClick={onDelete}
          disabled={remove.isPending}
        >
          <Trash2 aria-hidden className="size-4" />
          {t('common.delete')}
        </Button>
      )}
    </form>
  )
}
