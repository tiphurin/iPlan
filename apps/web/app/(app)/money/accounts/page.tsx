import { WalletDto } from '@iplan/contracts'
import { getTranslations } from 'next-intl/server'
import { BackLink } from '@/components/back-link'
import { AccountsView } from '@/components/money/accounts-view'
import { PageHeader } from '@/components/page-header'
import { serverApi } from '@/lib/server-api'

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ add?: string; edit?: string }>
}) {
  const [{ add, edit }, t, wallet] = await Promise.all([
    searchParams,
    getTranslations('finance'),
    serverApi('/api/finance/wallet', WalletDto),
  ])
  return (
    <>
      <div className="px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <BackLink href="/money" label={t('title')} />
      </div>
      <PageHeader title={t('account.title')} />
      <AccountsView initial={wallet} adding={add === '1'} editId={edit ?? null} />
    </>
  )
}
