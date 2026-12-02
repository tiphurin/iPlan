'use client'

import type {
  FinanceCategoryDto,
  PaymentMethod,
  TransactionDto,
  TransactionInput,
  WalletDto,
} from '@iplan/contracts'
import { money, refundTiming, toDecimalString } from '@iplan/core'
import { RotateCcw, Trash2 } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import { Attachments } from '@/components/attachments'
import { Button, buttonVariants } from '@/components/ui/button'
import { Chip, Segmented } from '@/components/ui/chip'
import { DateField } from '@/components/ui/date-fields'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { ApiError } from '@/lib/api-error'
import { cn } from '@/lib/cn'
import { confirmDialog } from '@/lib/confirm'
import { fmt } from '@/lib/expenses'
import { useCategoryName, useFinanceMutations } from '@/lib/finance'
import { useUnsavedChanges } from '@/lib/unsaved'
import { useFormat } from '@/lib/use-format'
import { CardFace } from './credit-card'
import { METHOD_ICON, cardLabel } from './wallet-parts'

const METHODS: PaymentMethod[] = ['card', 'transfer', 'cash', 'other']
/** Places people buy from most; the owner can type any other. */
const MERCHANTS = ['Shopee', 'Lazada', 'TikTok Shop', '7-Eleven', 'Makro', 'Big C', 'Lotus’s']

/** Up to `max` distinct values, presets first, then past answers. */
const merge = (a: readonly string[], b: readonly string[], max = 14) =>
  [...new Set([...a, ...b])].slice(0, max)

/**
 * Add or edit income, spending or a refund. Spending asks what was bought
 * (sub-category), where (Shopee, a mall…) and how it was paid (card → which
 * card, transfer/cash → which account). A refund belongs to one expense and
 * shows whether it lands on the same card bill or the next one.
 */
export function TransactionForm({
  categories,
  wallet,
  transaction,
  refundOf,
  defaultDate,
}: {
  categories: FinanceCategoryDto[]
  wallet: WalletDto
  transaction?: TransactionDto
  /** The expense being refunded (new refund, or editing one). */
  refundOf?: TransactionDto | undefined
  defaultDate: string
}) {
  const t = useTranslations()
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  // Warn before leaving with unsaved edits; saving or deleting clears it first.
  const { markSaved } = useUnsavedChanges(formRef)
  const categoryName = useCategoryName()
  const { saveTransaction, deleteTransaction } = useFinanceMutations()
  const refund = Boolean(refundOf)
  const [kind, setKind] = useState<'income' | 'expense'>(
    transaction?.kind === 'income' ? 'income' : 'expense',
  )
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? '')
  const [subcategory, setSubcategory] = useState(transaction?.subcategory ?? '')
  const [merchant, setMerchant] = useState(transaction?.merchant ?? '')
  const [merchantDetail, setMerchantDetail] = useState(transaction?.merchantDetail ?? '')
  const cards = wallet.cards.filter((c) => !c.archived || c.id === transaction?.cardId)
  const accounts = wallet.accounts.filter((a) => !a.archived || a.id === transaction?.accountId)
  const [method, setMethod] = useState<PaymentMethod | ''>(
    transaction?.paymentMethod ?? (transaction ? '' : cards.length > 0 ? 'card' : ''),
  )
  const [cardId, setCardId] = useState(transaction?.cardId ?? cards[0]?.id ?? '')
  const [date, setDate] = useState(transaction?.date ?? defaultDate)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const backTo = (d: string) => `/money?month=${d.slice(0, 7)}` as Route

  const shopping = categories.find((c) => c.id === categoryId)?.name === 'default:shopping'
  const presets = shopping ? (t.raw('finance.presets.shopping') as string[]) : []
  const subcategoryChips = merge(presets, wallet.suggestions.subcategories)
  const mall = t('finance.presets.mall')
  const merchantChips = merge([...MERCHANTS, mall], wallet.suggestions.merchants)
  const refundCard = refundOf?.cardId ? wallet.cards.find((c) => c.id === refundOf.cardId) : null

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (k: string) => String(form.get(k) ?? '').trim()
    const base = {
      title: value('title'),
      amount: value('amount').replaceAll(',', ''),
      date,
      note: value('note') || null,
    }
    const input: TransactionInput = refundOf
      ? { ...base, kind: 'refund', refundOfId: refundOf.id }
      : {
          ...base,
          kind,
          categoryId: categoryId || null,
          subcategory: kind === 'expense' ? subcategory.trim() || null : null,
          merchant: kind === 'expense' ? merchant.trim() || null : null,
          merchantDetail: kind === 'expense' ? merchantDetail.trim() || null : null,
          paymentMethod: method || null,
          cardId: method === 'card' ? cardId || null : null,
          accountId: method !== 'card' ? value('accountId') || null : null,
        }
    saveTransaction.mutate(
      { ...(transaction && { id: transaction.id }), input },
      {
        onSuccess: () => {
          markSaved()
          router.push(backTo(input.date))
          router.refresh()
        },
        onError: (e) => {
          setErrors(e instanceof ApiError ? e.fields : {})
          setFormError(t(`errors.${e instanceof ApiError ? e.code : 'INTERNAL'}`))
        },
      },
    )
  }

  async function onDelete() {
    if (!transaction || !(await confirmDialog(t('common.confirmDelete'), { danger: true }))) return
    await deleteTransaction.mutateAsync(transaction.id)
    markSaved()
    router.push(backTo(transaction.date))
    router.refresh()
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4 px-4" noValidate>
      {formError && (
        <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
          {formError}
        </p>
      )}

      {refundOf ? (
        <RefundOf original={refundOf} card={refundCard} wallet={wallet} date={date} />
      ) : (
        <Segmented
          label={t('finance.tx.kind')}
          value={kind}
          onChange={(k) => {
            setKind(k)
            setCategoryId('')
          }}
          options={(['expense', 'income'] as const).map((k) => ({
            value: k,
            label: t(`finance.tx.${k}`),
          }))}
        />
      )}

      <Field label={t('finance.tx.amount')} error={errors.amount}>
        <Input
          name="amount"
          inputMode="decimal"
          className="min-h-14 text-2xl font-bold tabular-nums"
          placeholder="0"
          defaultValue={
            transaction
              ? toDecimalString(money(BigInt(transaction.amountMinor), 'THB'))
              : refundOf
                ? toDecimalString(money(BigInt(refundOf.amountMinor), 'THB'))
                : ''
          }
        />
      </Field>
      <Field label={t('finance.tx.title')} error={errors.title}>
        <Input
          noLeadingSpace
          name="title"
          required
          maxLength={80}
          defaultValue={
            transaction?.title ??
            (refundOf ? t('finance.refund.defaultTitle', { title: refundOf.title }) : '')
          }
          autoComplete="off"
        />
      </Field>
      <Field label={t('finance.tx.date')} error={errors.date}>
        <DateField
          name="date"
          label={t('finance.tx.date')}
          value={date}
          onChange={setDate}
          min={refundOf?.date}
        />
      </Field>

      {!refund && (
        <>
          <ChipGroup label={t('finance.tx.category')} error={errors.categoryId}>
            {categories
              .filter((c) => c.kind === kind)
              .map((c) => (
                <Chip
                  key={c.id}
                  pressed={categoryId === c.id}
                  onClick={() => setCategoryId((cur) => (cur === c.id ? '' : c.id))}
                >
                  <span
                    aria-hidden
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  {categoryName(c.name)}
                </Chip>
              ))}
          </ChipGroup>

          {kind === 'expense' && (
            <>
              <ChipGroup
                label={t('finance.tx.subcategory')}
                hint={t('common.optional')}
                error={errors.subcategory}
              >
                {subcategoryChips.map((s) => (
                  <Chip
                    key={s}
                    pressed={subcategory === s}
                    onClick={() => setSubcategory((cur) => (cur === s ? '' : s))}
                  >
                    {s}
                  </Chip>
                ))}
              </ChipGroup>
              <Input
                aria-label={t('finance.tx.subcategory')}
                value={subcategory}
                maxLength={40}
                placeholder={t('finance.tx.subcategoryPlaceholder')}
                onChange={(e) => setSubcategory(e.target.value)}
              />

              <ChipGroup
                label={t('finance.tx.merchant')}
                hint={t('common.optional')}
                error={errors.merchant}
              >
                {merchantChips.map((m) => (
                  <Chip
                    key={m}
                    pressed={merchant === m}
                    onClick={() => setMerchant((cur) => (cur === m ? '' : m))}
                  >
                    {m}
                  </Chip>
                ))}
              </ChipGroup>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  aria-label={t('finance.tx.merchant')}
                  value={merchant}
                  maxLength={40}
                  placeholder={t('finance.tx.merchantPlaceholder')}
                  onChange={(e) => setMerchant(e.target.value)}
                />
                <Input
                  aria-label={t('finance.tx.merchantDetail')}
                  value={merchantDetail}
                  maxLength={60}
                  placeholder={
                    merchant === mall
                      ? t('finance.tx.whichMall')
                      : t('finance.tx.merchantDetailPlaceholder')
                  }
                  list="merchant-details"
                  onChange={(e) => setMerchantDetail(e.target.value)}
                />
                <datalist id="merchant-details">
                  {wallet.suggestions.merchantDetails.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
            </>
          )}

          <ChipGroup
            label={kind === 'income' ? t('finance.tx.receivedBy') : t('finance.tx.paidBy')}
            error={errors.paymentMethod}
          >
            {METHODS.map((m) => {
              const Icon = METHOD_ICON[m]
              return (
                <Chip
                  key={m}
                  pressed={method === m}
                  onClick={() => setMethod((cur) => (cur === m ? '' : m))}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`finance.method.${m}`)}
                </Chip>
              )
            })}
          </ChipGroup>

          {method === 'card' &&
            (cards.length === 0 ? (
              <Link
                href={'/money/cards?add=1' as Route}
                className={cn(buttonVariants({ variant: 'secondary' }), 'w-full')}
              >
                {t('finance.card.add')}
              </Link>
            ) : (
              <div>
                <div
                  role="radiogroup"
                  aria-label={t('finance.tx.whichCard')}
                  className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 py-1"
                >
                  {cards.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      role="radio"
                      aria-checked={cardId === card.id}
                      aria-label={cardLabel(card)}
                      onClick={() => setCardId(card.id)}
                      className={cn(
                        'w-40 shrink-0 snap-start rounded-xl transition',
                        cardId === card.id
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                          : 'opacity-60',
                      )}
                    >
                      <CardFace card={card} size="sm" />
                    </button>
                  ))}
                </div>
                {errors.cardId && (
                  <p role="alert" className="text-sm text-danger">
                    {errors.cardId}
                  </p>
                )}
              </div>
            ))}
          {(method === 'transfer' || method === 'cash' || method === 'other') &&
            accounts.length > 0 && (
              <Field
                label={kind === 'income' ? t('finance.tx.toAccount') : t('finance.tx.fromAccount')}
                hint={t('common.optional')}
                error={errors.accountId}
              >
                <Select name="accountId" defaultValue={transaction?.accountId ?? ''}>
                  <option value="">{t('finance.rule.none')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
        </>
      )}

      <Field label={t('finance.tx.note')} hint={t('common.optional')}>
        <Textarea name="note" rows={2} maxLength={500} defaultValue={transaction?.note ?? ''} />
      </Field>
      {transaction ? (
        <Attachments entityType="transaction" entityId={transaction.id} canEdit kind="slip" />
      ) : (
        <p className="text-sm text-muted-foreground">{t('attachments.saveFirst')}</p>
      )}
      <Button type="submit" size="lg" disabled={saveTransaction.isPending}>
        {t('common.save')}
      </Button>
      {transaction?.kind === 'expense' && (
        <Link
          href={`/money/transactions/new?refundOf=${transaction.id}` as Route}
          className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }), 'w-full')}
        >
          <RotateCcw aria-hidden className="size-4" />
          {t('finance.refund.add')}
        </Link>
      )}
      {transaction && (
        <Button variant="ghost" size="lg" className="text-danger" onClick={onDelete}>
          <Trash2 aria-hidden className="size-4" />
          {t('common.delete')}
        </Button>
      )}
    </form>
  )
}

function ChipGroup({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string | undefined
  children: ReactNode
}) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <p className="text-sm text-muted-foreground">
        {label}
        {hint && <span className="ml-1">({hint})</span>}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

/** The expense being refunded and where the money comes back on the card bill. */
function RefundOf({
  original,
  card,
  wallet,
  date,
}: {
  original: TransactionDto
  card: WalletDto['cards'][number] | null | undefined
  wallet: WalletDto
  date: string
}) {
  const t = useTranslations('finance.refund')
  const f = useFormat()
  const timing =
    card && date >= original.date ? refundTiming(original.date, date, card.statementDay) : null
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border bg-card px-3.5 py-3">
        <p className="text-xs text-muted-foreground">{t('of')}</p>
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate font-semibold">{original.title}</p>
          <p className="num font-semibold">{fmt(original.amountMinor, wallet.currency)}</p>
        </div>
        <p className="text-xs text-muted-foreground">
          {f.day(original.date)}
          {card && ` · ${cardLabel(card)}`}
          {original.merchant && ` · ${original.merchant}`}
        </p>
      </div>
      {timing && (
        <p
          className={cn(
            'rounded-xl px-3.5 py-2.5 text-sm',
            timing.sameStatement ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning',
          )}
        >
          {timing.sameStatement
            ? t('sameBill', { closing: f.day(timing.purchaseClosing) })
            : t('nextBill', {
                closing: f.day(timing.purchaseClosing),
                next: f.day(timing.refundClosing),
              })}
        </p>
      )}
    </div>
  )
}
