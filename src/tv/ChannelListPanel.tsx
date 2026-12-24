import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react'
import type { Channel, Programme } from '../api'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import { useFavorites } from '../store/favorites'
import { useChannels } from '../store/channels'
import { fmtTime, useT } from '../i18n'

/** Каким способом список листается в данный момент. */
export type ListZone = 'categories' | 'channels'

/**
 * Название канала в строке списка. Если не помещается, то в фокусе оно
 * «бежит строкой»: пауза → плавный проход → пауза, скорость ~1.4em/с,
 * вторая копия текста делает цикл бесшовным. Остальные строки обрезаются
 * многоточием — бегут одновременно только выбранная (как в Apple TV/Netflix).
 */
function MarqueeText({ text, active }: { text: string; active: boolean }) {
  const boxRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [anim, setAnim] = useState<{ shift: number; gap: number; dur: number } | null>(null)

  useLayoutEffect(() => {
    if (!active) { setAnim(null); return }
    const box = boxRef.current
    if (!box) return
    const measure = () => {
      // ссылку берём заново: при включении анимации React переиспользует
      // DOM-узел под обёртку, и замкнутая старая ссылка дала бы лишний сдвиг
      const t = textRef.current
      if (!t) return
      const width = t.getBoundingClientRect().width
      if (width - box.clientWidth <= 2) { setAnim(null); return }
      const fs = parseFloat(getComputedStyle(box).fontSize) || 22
      const gap = fs * 1.6
      const shift = width + gap
      // 80% цикла — равномерное движение, 20% — паузы на краях
      const dur = shift / (fs * 1.4) / 0.8
      setAnim({ shift, gap, dur })
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(box)
    return () => ro?.disconnect()
  }, [active, text])

  const motion = anim
    ? ({ '--marquee-shift': `-${anim.shift}px`, gap: `${anim.gap}px`, animationDuration: `${anim.dur}s` } as CSSProperties)
    : undefined

  return (
    <span ref={boxRef} className="block overflow-hidden whitespace-nowrap text-[1.05em] text-ink-1">
      {anim ? (
        <span className="tv-marquee inline-flex" style={motion}>
          <span ref={textRef} className="shrink-0">{text}</span>
          <span className="shrink-0" aria-hidden>{text}</span>
        </span>
      ) : (
        <span ref={textRef} className={active ? 'inline-block whitespace-nowrap' : 'block truncate'}>{text}</span>
      )}
    </span>
  )
}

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
  const [zone, setZone] = useState<ListZone>('channels')
  const [catIndex, setCatIndex] = useState(0)
  const [rowIndex, setRowIndex] = useState(0)
  // поля сверху и снизу, чтобы выбранная строка вставала ровно по центру
  const [centerPad, setCenterPad] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const catsRef = useRef<HTMLDivElement>(null)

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

  // выбранная строка всегда в центре: половина высоты списка уходит в поля
  // сверху и снизу, поэтому первая и последняя строки тоже могут встать в центр
  useLayoutEffect(() => {
    if (!open) return
    const box = listRef.current
    if (!box) return
    const first = box.querySelector<HTMLElement>('[data-row]')
    const rowHeight = first?.offsetHeight ?? 0
    const pad = Math.max(0, Math.round((box.clientHeight - rowHeight) / 2))
    setCenterPad((prev) => (prev === pad ? prev : pad))
  }, [open, rows.length])

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelectorAll('[data-row]')[Math.min(rowIndex, rows.length - 1)]
      ?.scrollIntoView({ block: 'center' })
  }, [rowIndex, rows.length, open, centerPad])

  // выбранная категория в однострочной ленте всегда прокручена в видимую часть
  useEffect(() => {
    if (!open) return
    catsRef.current?.querySelectorAll('[data-cat]')[Math.min(catIndex, cats.length - 1)]
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [catIndex, cats.length, open])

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
      if (key === 'ArrowUp') { setCatIndex((i) => Math.max(0, i - 1)); setRowIndex(0); return true }
      if (key === 'ArrowDown') { setCatIndex((i) => Math.min(cats.length - 1, i + 1)); setRowIndex(0); return true }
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
      className="absolute inset-y-0 left-0 flex w-[30%] max-w-[30em] flex-col border-r border-surface-3 bg-surface-1/95 pb-[2rem] backdrop-blur-sm"
      role="dialog"
      aria-label={t('channelList')}
    >
      {/* категории — одна горизонтальная лента: список каналов получает
          почти всю высоту панели, лента прокручивается к выбранной фишке */}
      <div className="shrink-0 border-b border-surface-3 px-[0.6em] py-[0.45em]">
        <div
          ref={catsRef}
          className="flex flex-nowrap gap-[0.35em] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {cats.map((cat, i) => (
            <button
              key={cat}
              data-cat={cat}
              onClick={() => { setCatIndex(i); setRowIndex(0); setZone('channels') }}
              className={`shrink-0 whitespace-nowrap rounded-[0.35em] px-[0.55em] py-[0.22em] text-[0.88em] transition ${
                i === catIndex
                  ? zone === 'categories'
                    ? 'bg-ink-1 text-surface ring-2 ring-ink-1'
                    : 'bg-ink-1/85 text-surface'
                  : 'bg-surface-2 text-ink-2 hover:bg-surface-3'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* строки каналов; снизу панель заканчивается над строкой-подсказкой
          пульта, а выбранная строка прокручивается в вертикальный центр */}
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ paddingTop: centerPad, paddingBottom: centerPad }}
      >
        {rows.map((c, i) => {
          const focused = i === rowIndex && zone === 'channels'
          return (
            <div
              key={c.id}
              data-row={c.id}
              onClick={() => { setRowIndex(i); setZone('channels'); onSelect(c) }}
              className={`mx-[0.35em] my-[0.08em] flex cursor-pointer items-center gap-[0.6em] rounded-[0.55em] px-[0.6em] py-[0.3em] transition-colors ${
                focused
                  ? 'bg-gradient-to-r from-ink-1/15 via-ink-1/10 to-transparent ring-1 ring-inset ring-ink-1/35'
                  : ''
              }`}
            >
              {/* номер канала — надстрочная подпись над названием (как в TV-гайдах) */}
              <ChannelLogo channel={c} size="sm" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block font-mono text-[0.72em] tabular-nums text-ink-3">{c.number}</span>
                <MarqueeText text={c.name} active={focused} />
              </span>
              {c.hd && <span className="shrink-0 rounded bg-surface-3 px-[0.3em] text-[0.72em] font-bold text-ink-1">HD</span>}
            </div>
          )
        })}
        {!rows.length && <p className="p-[1em] text-ink-2">{t('nothingFound')}</p>}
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
          <p className="truncate text-[1.4em] font-bold text-ink-1">{channel.name}</p>
          <p className="text-[0.9em] text-ink-2">{channel.number} · {channel.category}</p>
        </div>
      </div>
      {now ? (
        <>
          <p className="mt-[0.6em] text-[1.05em] text-ink-1/90">
            <span className="font-mono tabular-nums text-ink-3">{fmtTime(now.start)}–{fmtTime(now.stop)} </span>
            {now.title}
          </p>
          {now.description && <p className="mt-[0.3em] line-clamp-3 text-[0.85em] leading-snug text-ink-2">{now.description}</p>}
        </>
      ) : (
        <p className="mt-[0.6em] text-[0.95em] text-ink-3">{t('channels')}</p>
      )}
    </div>
  )
}
