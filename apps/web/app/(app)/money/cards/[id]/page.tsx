import { WalletDto } from '@iplan/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { BackLink } from '@/components/back-link'
import { CardDetail } from '@/components/money/card-detail'
import { PageHeader } from '@/components/page-header'
import { serverApi } from '@/lib/server-api'

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t, wallet] = await Promise.all([
    params,
    getTranslations('finance'),
    serverApi('/api/finance/wallet', WalletDto),
  ])
  const card = wallet.cards.find((c) => c.id === id)
  if (!card) notFound()
  return (
    <>
      <div className="px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <BackLink href="/money/cards" label={t('card.title')} history />
      </div>
      <PageHeader title={`${card.issuer} ${card.name}`} />
      <CardDetail cardId={id} initial={wallet} />
    </>
  )
}
