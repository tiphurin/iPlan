'use client'

import type {
  FinanceCategoryDto,
  PaymentMethod,
  RecurringKind,
  RecurringRuleDto,
  WalletDto,
} from '@iplan/contracts'
import { installmentProgress, money, toDecimalString } from '@iplan/core'
import { formatMonth } from '@iplan/i18n'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, SectionTitle } from '@/components/ui/card'
import { MonthField } from '@/components/ui/date-fields'
import { Segmented } from '@/components/ui/chip'
import { Field, Input, Select } from '@/components/ui/field'
import { ApiError } from '@/lib/api-error'
import { fmt } from '@/lib/expenses'
import {
  useCategories,
  useCategoryName,
  useFinanceMutations,
  useRules,
  useWallet,
} from '@/lib/finance'
import { useFormat } from '@/lib/use-format'
import { confirmDialog } from '@/lib/confirm'
import { InstallmentBar, cardLabel } from './wallet-parts'

const KINDS: RecurringKind[] = ['income', 'deduction', 'fixed']
const KIND_LABEL = { income: 'income', deduction: 'deductions', fixed: 'fixed' } as const
const METHODS: PaymentMethod[] = ['card', 'transfer', 'cash', 'other']
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

export function RulesView({
  initialRules,
  initialCategories,
  initialWallet,
  thisMonth,
}: {
  initialRules: RecurringRuleDto[]
  initialCategories: FinanceCategoryDto[]
  initialWallet: WalletDto
  thisMonth: string
}) {
  const t = useTranslations()
  const f = useFormat()
  const categoryName = useCategoryName()
  const { data: rules } = useRules(initialRules)
  const { data: categories } = useCategories(initialCategories)
  const { data: wallet } = useWallet(initialWallet)
  const cards = wallet.cards.filter((c) => !c.archived)
  const accounts = wallet.accounts.filter((a) => !a.archived)
  const cardById = new Map(wallet.cards.map((c) => [c.id, c]))
  const { saveRule, deleteRule } = useFinanceMutations()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function onSubmit(event: FormEvent<HTMLFormElement>, rule?: RecurringRuleDto) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (k: string) => String(form.get(k) ?? '').trim()
    saveRule.mutate(
      {
        ...(rule && { id: rule.id }),
        input: {
          kind: value('kind') as RecurringKind,
          name: value('name'),
          amount: value('amount').replaceAll(',', ''),
          startMonth: value('startMonth'),
          // Either an end month or a number of months (an installment of 10).
          ...(value('months')
            ? { months: Number(value('months')), endMonth: null }
            : { endMonth: value('endMonth') || null, months: null }),
          categoryId: value('categoryId') || null,
          dayOfMonth: value('dayOfMonth') ? Number(value('dayOfMonth')) : null,
          paymentMethod: (value('paymentMethod') || null) as PaymentMethod | null,
          cardId: value('paymentMethod') === 'card' ? value('cardId') || null : null,
          accountId: value('paymentMethod') !== 'card' ? value('accountId') || null : null,
        },
      },
      {
        onSuccess: () => {
          setEditing(null)
          setErrors({})
        },
        onError: (e) => setErrors(e instanceof ApiError ? e.fields : {}),
      },
    )
  }

  const payLabel = (rule: RecurringRuleDto) => {
    const card = rule.cardId ? cardById.get(rule.cardId) : undefined
    if (card) return cardLabel(card)
    return rule.paymentMethod ? t(`finance.method.${rule.paymentMethod}`) : null
  }

  // "Month 2 of 10" for rules with an end month that are running now.
  const progress = (rule: RecurringRuleDto) => {
    const p = installmentProgress(rule.startMonth, rule.endMonth, thisMonth)
    if (!p || p.total === null) return null
    return (
      <span className="mt-1 block space-y-1">
        <span className="block text-xs font-medium text-l1">
          {t('finance.rule.progress', { n: p.n, total: p.total })}
        </span>
        <InstallmentBar n={p.n} total={p.total} />
      </span>
    )
  }

  const form = (rule?: RecurringRuleDto) => (
    <Card>
      <form onSubmit={(e) => onSubmit(e, rule)} className="space-y-3">
        <Field label={t('finance.rule.kind')}>
          <Select name="kind" defaultValue={rule?.kind ?? 'fixed'}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`finance.${KIND_LABEL[k]}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('finance.rule.name')} error={errors.name}>
          <Input noLeadingSpace name="name" required maxLength={60} defaultValue={rule?.name} />
        </Field>
        <Field label={t('finance.rule.amount')} error={errors.amount}>
          <Input
            name="amount"
            inputMode="decimal"
            defaultValue={rule ? toDecimalString(money(BigInt(rule.amountMinor), 'THB')) : ''}
          />
        </Field>
        <Field label={t('finance.rule.day')} hint={t('common.optional')} error={errors.dayOfMonth}>
          <Select name="dayOfMonth" defaultValue={rule?.dayOfMonth ?? ''}>
            <option value="">{t('finance.rule.none')}</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {t('finance.card.everyDay', { day: d })}
              </option>
            ))}
          </Select>
        </Field>
        <PaymentFields rule={rule} cards={cards} accounts={accounts} errors={errors} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('finance.rule.start')} error={errors.startMonth}>
            <MonthField
              name="startMonth"
              label={t('finance.rule.start')}
              defaultValue={rule?.startMonth ?? thisMonth}
            />
          </Field>
          <Field
            label={t('finance.rule.end')}
            hint={t('finance.rule.endHint')}
            error={errors.endMonth}
          >
            <MonthField
              name="endMonth"
              label={t('finance.rule.end')}
              defaultValue={rule?.endMonth ?? undefined}
              optional
            />
          </Field>
        </div>
        <Field
          label={t('finance.rule.months')}
          hint={t('finance.rule.monthsHint')}
          error={errors.months}
        >
          <Input name="months" inputMode="numeric" maxLength={3} placeholder="10" />
        </Field>
        <Field label={t('finance.rule.category')} error={errors.categoryId}>
          <Select name="categoryId" defaultValue={rule?.categoryId ?? ''}>
            <option value="">{t('finance.rule.none')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryName(c.name)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setEditing(null)}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={saveRule.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Card>
  )

  return (
    <div className="space-y-5 px-4">
      {KINDS.map((kind) => (
        <section key={kind}>
          <SectionTitle>{t(`finance.${KIND_LABEL[kind]}`)}</SectionTitle>
          <ul className="space-y-2">
            {rules
              .filter((r) => r.kind === kind)
              .map((rule) =>
                editing === rule.id ? (
                  <li key={rule.id}>{form(rule)}</li>
                ) : (
                  <li key={rule.id}>
                    <Card className="flex items-center gap-3 p-3">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setEditing(rule.id)}
                      >
                        <span className="block truncate font-medium">{rule.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatMonth(rule.startMonth, { locale: f.locale })}
                          {rule.endMonth &&
                            ` – ${formatMonth(rule.endMonth, { locale: f.locale })}`}
                          {rule.dayOfMonth &&
                            ` · ${t('finance.card.everyDay', { day: rule.dayOfMonth })}`}
                        </span>
                        {(rule.cardId || rule.paymentMethod) && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {payLabel(rule)}
                          </span>
                        )}
                        {progress(rule)}
                      </button>
                      <span className="font-semibold tabular-nums">
                        {fmt(rule.amountMinor, 'THB')}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-danger"
                        aria-label={t('common.delete')}
                        onClick={async () =>
                          (await confirmDialog(t('common.confirmDelete'), { danger: true })) &&
                          deleteRule.mutate(rule.id)
                        }
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </Button>
                    </Card>
                  </li>
                ),
              )}
          </ul>
        </section>
      ))}
      {editing === 'new' ? (
        form()
      ) : (
        <Button variant="secondary" size="lg" onClick={() => setEditing('new')}>
          <Plus aria-hidden className="size-5" />
          {t('finance.rule.add')}
        </Button>
      )}
    </div>
  )
}

/** How a recurring item is paid: card (which one) or transfer/cash (from which account). */
function PaymentFields({
  rule,
  cards,
  accounts,
  errors,
}: {
  rule?: RecurringRuleDto | undefined
  cards: WalletDto['cards']
  accounts: WalletDto['accounts']
  errors: Record<string, string>
}) {
  const t = useTranslations()
  const [method, setMethod] = useState<PaymentMethod | ''>(rule?.paymentMethod ?? '')
  return (
    <div className="space-y-3">
      <input type="hidden" name="paymentMethod" value={method} />
      <div className="space-y-1.5">
        <p className="text-sm text-muted-foreground">{t('finance.tx.paidBy')}</p>
        <Segmented
          label={t('finance.tx.paidBy')}
          value={method}
          onChange={setMethod}
          options={[
            { value: '' as const, label: t('finance.rule.none') },
            ...METHODS.map((m) => ({ value: m, label: t(`finance.method.${m}`) })),
          ]}
        />
      </div>
      {method === 'card' && (
        <Field label={t('finance.tx.whichCard')} error={errors.cardId}>
          <Select name="cardId" defaultValue={rule?.cardId ?? cards[0]?.id ?? ''}>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {cardLabel(c)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {method !== '' && method !== 'card' && accounts.length > 0 && (
        <Field label={t('finance.tx.account')} error={errors.accountId}>
          <Select name="accountId" defaultValue={rule?.accountId ?? ''}>
            <option value="">{t('finance.rule.none')}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  )
}
