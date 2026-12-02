import { todayKey } from '@iplan/i18n'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { BackLink } from '@/components/back-link'
import { TransactionForm } from '@/components/money/transaction-form'
import { PageHeader } from '@/components/page-header'
import { findTransaction, formData } from '@/lib/finance-server'

export default async function NewTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; refundOf?: string }>
}) {
  const { date, refundOf: refundOfId } = await searchParams
  const today = todayKey('Asia/Bangkok')
  // From a month view, default to today if it's that month, else the 1st of the month.
  const defaultDate =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? today.startsWith(date.slice(0, 7))
        ? today
        : date
      : today
  const [t, [categories, wallet], refundOf] = await Promise.all([
    getTranslations('finance'),
    formData(),
    refundOfId ? findTransaction(refundOfId) : null,
  ])
  if (refundOfId && refundOf?.kind !== 'expense') notFound()
  return (
    <>
      <div className="px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <BackLink href="/money" label={t('title')} history />
      </div>
      <PageHeader title={refundOf ? t('refund.add') : t('addTransaction')} />
      <TransactionForm
        categories={categories}
        wallet={wallet}
        refundOf={refundOf ?? undefined}
        defaultDate={refundOf && refundOf.date > today ? refundOf.date : defaultDate}
      />
    </>
  )
}
