'use client'

import { PlaceDto, type TripItemDto } from '@iplan/contracts'
import { useQuery } from '@tanstack/react-query'
import { Link2, MapPin, Search, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useState } from 'react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { apiFetch } from '@/lib/api-client'
import { useFormat } from '@/lib/use-format'

/** Plan items an expense can belong to (not waking up or going to bed). */
const linkable = (i: TripItemDto) => i.kind !== 'wake' && i.kind !== 'sleep'

/**
 * Where the money was spent: either a plan item (any day of the trip, the
 * chosen day first) or a place typed in, with suggestions from the plan and
 * the free place search. Picking a plan item links the expense to it.
 */
export function ExpensePlaceField({
  items,
  day,
  itemId,
  place,
  near,
  onLink,
  onPlace,
}: {
  items: TripItemDto[]
  /** The expense's day: its plan items are listed first. */
  day: string
  itemId: string
  place: string
  near?: { lat: number; lng: number } | undefined
  onLink: (item: TripItemDto | null) => void
  onPlace: (place: string) => void
}) {
  const t = useTranslations('expenses.form')
  const f = useFormat()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(place.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [place])

  const linked = items.find((i) => i.id === itemId)
  const typed = place.trim().toLowerCase()
  const planned = items
    .filter(linkable)
    .filter((i) => !typed || i.title.toLowerCase().includes(typed))
    // The expense's day first, then the rest of the trip in order.
    .sort((a, b) => Number(b.dayDate === day) - Number(a.dayDate === day))
    .slice(0, 30)
  const params = new URLSearchParams({ q: query })
  if (near) {
    params.set('lat', String(near.lat))
    params.set('lng', String(near.lng))
  }
  const { data } = useQuery({
    queryKey: ['places', params.toString()],
    queryFn: () => apiFetch(`/api/places?${params.toString()}`, { schema: z.array(PlaceDto) }),
    enabled: open && !linked && query.length >= 2,
    staleTime: 5 * 60_000,
  })
  const found = [...new Set((data ?? []).map((p) => p.name.slice(0, 120)))].filter(
    (n) => n !== place,
  )

  if (linked) {
    return (
      <div className="flex min-h-12 items-center gap-3 rounded-2xl border bg-card py-1.5 pr-1.5 pl-3.5">
        <Link2 aria-hidden className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{linked.title}</span>
          <span className="block text-xs text-muted-foreground">
            {t('linkedToPlan', { day: f.day(linked.dayDate) })}
          </span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('unlink')}
          onClick={() => onLink(null)}
        >
          <X aria-hidden className="size-5" />
        </Button>
      </div>
    )
  }

  const show = open && (planned.length > 0 || found.length > 0)
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <MapPin
          aria-hidden
          className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          name="place"
          className="pl-9"
          value={place}
          maxLength={120}
          autoComplete="off"
          noLeadingSpace
          role="combobox"
          aria-expanded={show}
          aria-controls={`${id}-list`}
          placeholder={t('placePlaceholder')}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            onPlace(e.target.value)
            setOpen(true)
          }}
        />
      </div>
      {show && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="max-h-80 divide-y overflow-y-auto overscroll-contain rounded-2xl border bg-card"
        >
          {planned.length > 0 && (
            <li role="presentation" className="px-3 py-1.5 text-xs font-semibold text-faint">
              {t('fromPlan')}
            </li>
          )}
          {planned.map((i) => (
            <li key={i.id} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm active:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onLink(i)
                  setOpen(false)
                }}
              >
                <Link2 aria-hidden className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                <span className="shrink-0 text-xs text-faint">{f.day(i.dayDate)}</span>
              </button>
            </li>
          ))}
          {found.length > 0 && (
            <li role="presentation" className="px-3 py-1.5 text-xs font-semibold text-faint">
              {t('fromSearch')}
            </li>
          )}
          {found.map((name) => (
            <li key={name} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm active:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPlace(name)
                  setOpen(false)
                }}
              >
                <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
