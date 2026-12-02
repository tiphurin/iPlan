import type { CreditCardDto } from '@iplan/contracts'
import { cn } from '@/lib/cn'

/** Network mark as plain lettering (no brand artwork in the repo). */
const NETWORK_LABEL: Record<string, string> = {
  visa: 'VISA',
  mastercard: 'mastercard',
  jcb: 'JCB',
  amex: 'AMEX',
  unionpay: 'UnionPay',
}

/**
 * A credit card drawn like the real one: the card's colour as a soft gradient,
 * chip, last 4 digits, holder and expiry. Only what we store is shown; the full
 * number and CVV never exist in the app.
 */
export function CardFace({
  card,
  size = 'md',
  badge,
  className,
}: {
  card: Pick<
    CreditCardDto,
    | 'issuer'
    | 'name'
    | 'holderName'
    | 'network'
    | 'last4'
    | 'expMonth'
    | 'expYear'
    | 'color'
    | 'supplementary'
  >
  size?: 'sm' | 'md'
  /** Small label in the top-right corner (e.g. "Supplementary"). */
  badge?: string | undefined
  className?: string
}) {
  const small = size === 'sm'
  const exp =
    card.expMonth && card.expYear
      ? `${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`
      : '••/••'
  return (
    <div
      className={cn(
        'relative aspect-[1.586] w-full overflow-hidden text-white shadow-[0_10px_24px_-12px_rgba(0,0,0,.55)] select-none',
        small ? 'rounded-xl p-2.5' : 'rounded-[18px] p-4',
        className,
      )}
      style={{
        backgroundColor: card.color,
        backgroundImage: `radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,.28), transparent 55%), linear-gradient(135deg, rgba(255,255,255,.10), rgba(0,0,0,.30))`,
      }}
    >
      {/* Soft rings for a little depth, like the trip hero. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -bottom-16 size-44 rounded-full border-[22px] border-white/10"
      />
      <div className="relative flex h-full flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p
              className={cn(
                'truncate font-display font-bold tracking-wide',
                small ? 'text-[11px]' : 'text-base',
              )}
            >
              {card.issuer}
            </p>
            <p className={cn('truncate opacity-85', small ? 'text-[10px]' : 'text-sm')}>
              {card.name}
            </p>
          </div>
          {badge && (
            <span
              className={cn(
                'shrink-0 rounded-full bg-white/22 font-semibold backdrop-blur',
                small ? 'px-1.5 text-[9px]' : 'px-2 py-0.5 text-[11px]',
              )}
            >
              {badge}
            </span>
          )}
        </div>
        {/* EMV chip */}
        <span
          aria-hidden
          className={cn(
            'mt-auto rounded-[5px] bg-gradient-to-br from-[#f6e27a] via-[#d9b54a] to-[#b8892b] opacity-90',
            small ? 'mb-1 h-3.5 w-5' : 'mb-2 h-7 w-10',
          )}
        />
        <p
          className={cn(
            'font-mono tracking-[0.18em] tabular-nums',
            small ? 'text-[11px]' : 'text-lg',
          )}
        >
          •••• {card.last4 ?? '••••'}
        </p>
        <div className={cn('flex items-end justify-between gap-2', small ? 'mt-0.5' : 'mt-1.5')}>
          <div className="min-w-0">
            {!small && (
              <p className="text-[9px] tracking-wider uppercase opacity-70">Card holder</p>
            )}
            <p
              className={cn(
                'truncate font-medium uppercase',
                small ? 'text-[9px]' : 'text-[13px] tracking-wide',
              )}
            >
              {card.holderName ?? '—'}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {!small && <p className="text-[9px] tracking-wider uppercase opacity-70">Valid thru</p>}
            <p className={cn('font-mono tabular-nums', small ? 'text-[9px]' : 'text-[13px]')}>
              {exp}
            </p>
          </div>
          {card.network && (
            <p
              className={cn(
                'shrink-0 font-display font-bold italic',
                small ? 'text-[10px]' : 'text-lg',
              )}
            >
              {NETWORK_LABEL[card.network]}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
