import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { BackLink } from '@/components/back-link'
import { TransactionForm } from '@/components/money/transaction-form'
import { PageHeader } from '@/components/page-header'
import { findTransaction, formData } from '@/lib/finance-server'

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [t, [categories, wallet], transaction] = await Promise.all([
    getTranslations('finance'),
    formData(),
    findTransaction(id),
  ])
  if (!transaction) notFound()
  const refundOf = transaction.refundOfId ? await findTransaction(transaction.refundOfId) : null
  return (
    <>
      <div className="px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <BackLink href="/money" label={t('title')} history />
      </div>
      <PageHeader title={transaction.kind === 'refund' ? t('refund.edit') : t('editTransaction')} />
      <TransactionForm
        categories={categories}
        wallet={wallet}
        transaction={transaction}
        refundOf={refundOf ?? undefined}
        defaultDate={transaction.date}
      />
    </>
  )
}
