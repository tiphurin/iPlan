import { FinanceCategoryDto, TransactionDto, WalletDto } from '@iplan/contracts'
import { z } from 'zod'
import { ApiError } from './api-error'
import { serverApi } from './server-api'

/** What the transaction form needs: categories and the wallet (cards, accounts, suggestions). */
export function formData() {
  return Promise.all([
    serverApi('/api/finance/categories', z.array(FinanceCategoryDto)),
    serverApi('/api/finance/wallet', WalletDto),
  ])
}

/** One of your transactions, or null when it isn't yours or doesn't exist. */
export async function findTransaction(id: string): Promise<TransactionDto | null> {
  if (!z.uuid().safeParse(id).success) return null
  try {
    return await serverApi(`/api/finance/transactions/${id}`, TransactionDto)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}
