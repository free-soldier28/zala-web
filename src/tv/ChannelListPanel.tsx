import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { Channel, Programme } from '../api'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import { useFavorites } from '../store/favorites'
import { useChannels } from '../store/channels'
import { fmtTime, useT } from '../i18n'

/** Каким способом список листается в данный момент. */
export type ListZone = 'categories' | 'channels'

interface Props {
  open: boolean
  /** куда панель отдаёт свой разбор клавиш (императивный handle) */
  apiRef: MutableRefObject<{ handleKey(key: string): boolean } | null>
  onSelect(channel: Channel): void
  currentId: string | null
  /** меняется при каждом открытии: по нему сбрасывается позиция */
  focusResetKey: number
}

/**
 * Панель каналов: категории сверху, строки каналов ниже. Управление пультом:
 * ↑↓ — канал, ← — категории, → — вернуться к каналам, OK — включить.
 */
export function ChannelListPanel({ open, apiRef, onSelect, currentId, focusResetKey }: Props) {
  const t = useT()
  const channels = useChannels((s) => s.channels)
  const categories = useChannels((s) => s.categories)
  const favorites = useFavorites((s) => s.ids)
  const toggleFavorite = useFavorites((s) => s.toggle)
  const [zone, setZone] = useState<ListZone>('channels')
  const [catIndex, setCatIndex] = useState(0)
  const [rowIndex, setRowIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const cats = categories.length ? categories : [t('all')]
  const rows = useMemo(() => {
    const cat = cats[Math.min(catIndex, cats.length - 1)]
    const match = (c: Channel) => {
      if (cat === 'HD') return c.hd
      if (cat === t('favorites')) return favorites.includes(c.id)
      // первая категория — служебная «Все»: ничего не фильтрует
      if (cat === cats[0]) return true
      return c.subjects?.includes(cat) ?? c.category === cat
    }
    // взрослые каналы в списке под пульт не показываем
    return channels.filter((c) => match(c) && !c.adult)
  }, [channels, cats, catIndex, favorites, t])

  // при открытии и смене набора строк курсор на текущий канал или в начало
  useEffect(() => {
    if (!open) return
    const idx = rows.findIndex((c) => c.id === currentId)
    setRowIndex(idx >= 0 ? idx : 0)
    setZone('channels')
  }, [open, focusResetKey]) // rows намеренно не в зависимостях: сброс нужен только при открытии

  // выбранная строка всегда видна
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelectorAll('[data-row]')[Math.min(rowIndex, rows.length - 1)]
      ?.scrollIntoView({ block: 'nearest' })
  }, [rowIndex, rows.length, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  /**
   * Шаг по панели от нормализованной клавиши; true — клавиша израсходована.
   * Само нажатие (Enter/OK) даёт onSelect, «назад» обрабатывает экран.
   */
  const handleKey = (key: string): boolean => {
    if (zone === 'categories') {
      if (key === 'ArrowUp') { setCatIndex((i) => Math.max(0, i - 1)); return true }
      if (key === 'ArrowDown') { setCatIndex((i) => Math.min(cats.length - 1, i + 1)); return true }
      if (key === 'ArrowRight' || key === 'Enter' || key === ' ') { setZone('channels'); return true }
      return false
    }
    if (key === 'ArrowUp') { setRowIndex((i) => Math.max(0, i - 1)); return true }
    if (key === 'ArrowDown') { setRowIndex((i) => Math.min(Math.max(0, rows.length - 1), i + 1)); return true }
    if (key === 'ArrowLeft') { setZone('categories'); return true }
    if (key === 'Enter' || key === ' ') {
      const channel = rows[Math.min(rowIndex, rows.length - 1)]
      if (channel) onSelect(channel)
      return true
    }
    return false
  }
  apiRef.current = { handleKey }

  // размонтирование снимает handle; пустой массив — иначе cleanup после
  // каждого рендера обнулял бы handle и клавиши уходили мимо панели
  useEffect(() => () => { apiRef.current = null }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="absolute inset-y-0 left-0 flex w-[30%] max-w-[30em] flex-col bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-label={t('channelList')}
    >
      {/* категории */}
      <div className="flex shrink-0 flex-wrap gap-[0.4em] border-b border-white/10 p-[0.8em] pb-[0.6em]">
        {cats.map((cat, i) => (
          <button
            key={cat}
            onClick={() => { setCatIndex(i); setZone('channels') }}
            className={`rounded-[0.35em] px-[0.7em] py-[0.25em] text-[0.95em] transition ${
              i === catIndex
                ? zone === 'categories'
                  ? 'bg-white text-black ring-2 ring-white'
                  : 'bg-white/80 text-black'
                : 'bg-white/10 text-white/75'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* строки каналов; снизу запас, чтобы последняя строка и «ничего не найдено»
          не уезжали под строку-подсказку пульта */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-[0.3em] pb-[3.5em]">
        {rows.map((c, i) => {
          const focused = i === rowIndex && zone === 'channels'
          return (
            <div
              key={c.id}
              data-row={c.id}
              onClick={() => { setRowIndex(i); setZone('channels'); onSelect(c) }}
              className={`flex cursor-pointer items-center gap-[0.6em] px-[0.9em] py-[0.3em] ${
                focused ? 'bg-white/15 ring-2 ring-inset ring-white' : ''
              }`}
            >
              <ChannelLogo channel={c} size="sm" />
              <span className="min-w-0 flex-1 truncate text-[1.05em] text-white">{c.name}</span>
              {c.hd && <span className="rounded bg-white/15 px-[0.3em] text-[0.72em] font-bold">HD</span>}
              <button
                data-no-close
                onClick={(e) => { e.stopPropagation(); toggleFavorite(c.id) }}
                className={`shrink-0 p-[0.3em] ${favorites.includes(c.id) ? 'text-live' : 'text-white/40'}`}
                aria-label={favorites.includes(c.id) ? t('removeFromFavorites') : t('addToFavorites')}
              >
                <svg viewBox="0 0 24 24" className="h-[1.2em] w-[1.2em]" fill={favorites.includes(c.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                  <path d="m12 21-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21z" />
                </svg>
              </button>
            </div>
          )
        })}
        {!rows.length && <p className="p-[1em] text-white/60">{t('nothingFound')}</p>}
      </div>
    </div>
  )
}

/** Плашка-превью выбранного в списке канала: что идёт сейчас (для правой части). */
export function ChannelPreview({ channel, now }: { channel: Channel; now?: Programme }) {
  const t = useT()
  return (
    <div className="p-[1.2em]">
      <div className="flex items-center gap-[0.6em]">
        <ChannelLogo channel={channel} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-[1.4em] font-bold text-white">{channel.name}</p>
          <p className="text-[0.9em] text-white/60">{channel.number} · {channel.category}</p>
        </div>
      </div>
      {now ? (
        <>
          <p className="mt-[0.6em] text-[1.05em] text-white/90">
            <span className="font-mono tabular-nums text-white/55">{fmtTime(now.start)}–{fmtTime(now.stop)} </span>
            {now.title}
          </p>
          {now.description && <p className="mt-[0.3em] line-clamp-3 text-[0.85em] leading-snug text-white/60">{now.description}</p>}
        </>
      ) : (
        <p className="mt-[0.6em] text-[0.95em] text-white/50">{t('channels')}</p>
      )}
    </div>
  )
}
