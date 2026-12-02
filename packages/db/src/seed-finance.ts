/**
 * Adds your own cards, accounts and recurring items from
 * packages/db/seed/private/finance/*.json (gitignored) to the person with that
 * email. It only ever adds what is missing: anything already there (matched by
 * name) is left exactly as you edited it in the app, so running it again is safe.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { endMonthFor, parseMoney } from '@iplan/core'
import { eq } from 'drizzle-orm'
import { createDb } from './client'
import { loadRootEnv, requireDatabaseUrl } from './env'
import * as schema from './schema'

loadRootEnv()

const DIR = fileURLToPath(new URL('../seed/private/finance/', import.meta.url))

interface FinanceSeedFile {
  email: string
  accounts?: {
    name: string
    kind: 'bank' | 'cash' | 'ewallet' | 'other'
    institution?: string | null
    color?: string
    opening?: string
    openingDate: string
  }[]
  cards?: {
    key: string
    issuer: string
    name: string
    holder?: string | null
    network?: 'visa' | 'mastercard' | 'jcb' | 'amex' | 'unionpay' | null
    last4?: string | null
    expMonth?: number | null
    expYear?: number | null
    statementDay: number
    dueDay: number
    supplementary?: boolean
    color?: string
  }[]
  rules?: {
    kind: 'income' | 'deduction' | 'fixed'
    name: string
    amount: string
    startMonth: string
    endMonth?: string | null
    months?: number | null
    day?: number | null
    /** A card `key` from this file. */
    card?: string | null
    /** An account name. */
    account?: string | null
    /** Built-in category key, e.g. "shopping". */
    category?: string | null
  }[]
}

async function main() {
  const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.json')) : []
  if (files.length === 0) {
    console.warn(`No finance files in ${DIR}. Nothing to do.`)
    return
  }
  const db = createDb(requireDatabaseUrl(), { max: 1 })
  for (const name of files) {
    const file = JSON.parse(readFileSync(DIR + name, 'utf8')) as FinanceSeedFile
    const email = file.email.trim().toLowerCase()
    if (email.startsWith('change-me')) throw new Error(`${name}: put your sign-in email in "email"`)
    const added = { accounts: 0, cards: 0, rules: 0, kept: 0 }
    await db.transaction(async (tx) => {
      const [owner] = await tx
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.email, email))
        .limit(1)
      if (!owner) throw new Error(`${name}: no account with email ${email} — sign in once first`)
      const ownerId = owner.id

      const accounts = new Map(
        (
          await tx
            .select({ id: schema.financeAccount.id, name: schema.financeAccount.name })
            .from(schema.financeAccount)
            .where(eq(schema.financeAccount.ownerId, ownerId))
        ).map((a) => [a.name, a.id]),
      )
      for (const a of file.accounts ?? []) {
        if (accounts.has(a.name)) {
          added.kept++
          continue
        }
        const [row] = await tx
          .insert(schema.financeAccount)
          .values({
            ownerId,
            name: a.name,
            kind: a.kind,
            institution: a.institution ?? null,
            color: a.color ?? '#0e7490',
            openingBalanceMinor: parseMoney(a.opening ?? '0', 'THB').amount,
            openingDate: a.openingDate,
            sortOrder: accounts.size,
          })
          .returning({ id: schema.financeAccount.id })
        if (row) accounts.set(a.name, row.id)
        added.accounts++
      }

      // A card is the same card when bank, name and holder match.
      const cardKey = (issuer: string, cardName: string, holder: string | null) =>
        [issuer, cardName, holder ?? ''].join('|').toLowerCase()
      const existingCards = await tx
        .select()
        .from(schema.creditCard)
        .where(eq(schema.creditCard.ownerId, ownerId))
      const cards = new Map(
        existingCards.map((c) => [cardKey(c.issuer, c.name, c.holderName), c.id]),
      )
      const cardIds = new Map<string, string>()
      let order = existingCards.length
      for (const c of file.cards ?? []) {
        const k = cardKey(c.issuer, c.name, c.holder ?? null)
        let id = cards.get(k)
        if (id) {
          added.kept++
        } else {
          const [row] = await tx
            .insert(schema.creditCard)
            .values({
              ownerId,
              issuer: c.issuer,
              name: c.name,
              holderName: c.holder ?? null,
              network: c.network ?? null,
              last4: c.last4 ?? null,
              expMonth: c.expMonth ?? null,
              expYear: c.expYear ?? null,
              statementDay: c.statementDay,
              dueDay: c.dueDay,
              supplementary: c.supplementary ?? false,
              color: c.color ?? '#1e293b',
              sortOrder: order++,
            })
            .returning({ id: schema.creditCard.id })
          id = row?.id
          added.cards++
        }
        if (id) cardIds.set(c.key, id)
      }

      const categories = await tx
        .select({ id: schema.financeCategory.id, name: schema.financeCategory.name })
        .from(schema.financeCategory)
        .where(eq(schema.financeCategory.ownerId, ownerId))
      const rules = await tx
        .select({ name: schema.recurringRule.name })
        .from(schema.recurringRule)
        .where(eq(schema.recurringRule.ownerId, ownerId))
      const ruleNames = new Set(rules.map((r) => r.name))
      let ruleOrder = rules.length
      for (const r of file.rules ?? []) {
        if (ruleNames.has(r.name)) {
          added.kept++
          continue
        }
        const cardId = r.card ? cardIds.get(r.card) : undefined
        if (r.card && !cardId)
          throw new Error(`${name}: rule "${r.name}" uses unknown card "${r.card}"`)
        const accountId = r.account ? accounts.get(r.account) : undefined
        if (r.account && !accountId)
          throw new Error(`${name}: rule "${r.name}" uses unknown account "${r.account}"`)
        await tx.insert(schema.recurringRule).values({
          ownerId,
          kind: r.kind,
          name: r.name,
          amountMinor: parseMoney(r.amount, 'THB').amount,
          startMonth: r.startMonth,
          endMonth: r.months ? endMonthFor(r.startMonth, r.months) : (r.endMonth ?? null),
          categoryId: categories.find((c) => c.name === `default:${r.category}`)?.id ?? null,
          dayOfMonth: r.day ?? null,
          paymentMethod: cardId ? 'card' : accountId ? 'transfer' : null,
          cardId: cardId ?? null,
          accountId: accountId ?? null,
          sortOrder: ruleOrder++,
        })
        ruleNames.add(r.name)
        added.rules++
      }
    })
    console.warn(
      `${name}: added ${added.cards} cards, ${added.accounts} accounts, ${added.rules} recurring items; kept ${added.kept} already there`,
    )
  }
  await db.$client.end()
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
