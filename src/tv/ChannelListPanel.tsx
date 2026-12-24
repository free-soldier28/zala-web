import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react'
import type { Channel, Programme } from '../api'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import { useFavorites } from '../store/favorites'
import { epgKeyFor, useChannels } from '../store/channels'
import { fmtDay, fmtTime, useT } from '../i18n'

/** Каким способом список листается в данный момент. */
export type ListZone = 'categories' | 'channels' | 'programmes'

const startOfDay = (ts: number): number => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

const shiftDayStart = (ts: number, delta: number): number => {
  const d = new Date(ts)
  d.setDate(d.getDate() + delta)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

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
  /** выбрать передачу канала (прошедшие — из архива, с её начала) */
  onSelectProgramme(channel: Channel, programme: Programme): void
  /** сообщает активную зону, чтобы нижняя подсказка соответствовала кнопкам */
  onZoneChange?: (zone: ListZone) => void
  /** передача, которая сейчас воспроизводится у пользователя (эфир или архив) */
  playingProgramme?: Programme | null
  currentId: string | null
  /** меняется при каждом открытии: по нему сбрасывается позиция */
  focusResetKey: number
}

/**
 * Панель каналов: категории сверху, строки каналов ниже. Управление пультом:
 * ↑↓ — канал, ← — категории, → — программы канала, OK — включить.
 * Справа от списка по → открывается компактная панель передач выбранного канала.
 */
export function ChannelListPanel({
  open, apiRef, onSelect, onSelectProgramme, onZoneChange, playingProgramme, currentId, focusResetKey,
}: Props) {
  const t = useT()
  const channels = useChannels((s) => s.channels)
  const categories = useChannels((s) => s.categories)
  const favorites = useFavorites((s) => s.ids)
  const epgMap = useChannels((s) => s.epgByChannelDate)
  const epgSettled = useChannels((s) => s.epgSettled)
  const ensureEpg = useChannels((s) => s.ensureEpg)
  const [zone, setZone] = useState<ListZone>('channels')
  const [catIndex, setCatIndex] = useState(0)
  const [rowIndex, setRowIndex] = useState(0)
  // null — курсор сам встаёт на идущую сейчас передачу (или последнюю записанную)
  const [progIndex, setProgIndex] = useState<number | null>(null)
  const [nowTs, setNowTs] = useState(() => Date.now())
  // поля сверху и снизу, чтобы выбранная строка вставала ровно по центру
  const [centerPad, setCenterPad] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const catsRef = useRef<HTMLDivElement>(null)
  const progListRef = useRef<HTMLDivElement>(null)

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
    setProgIndex(null)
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

  // ── программы выбранного канала (открываются по → из списка каналов) ──
  const todayStart = startOfDay(nowTs)
  const yesterdayStart = shiftDayStart(todayStart, -1)
  const scheduleChannel = zone === 'programmes'
    ? rows[Math.min(rowIndex, Math.max(0, rows.length - 1))]
    : undefined
  const prevKey = scheduleChannel ? epgKeyFor(scheduleChannel.id, new Date(yesterdayStart)) : ''
  const todayKey = scheduleChannel ? epgKeyFor(scheduleChannel.id, new Date(todayStart)) : ''

  useEffect(() => {
    onZoneChange?.(zone)
  }, [zone, onZoneChange])

  // пока открыта панель программ, держим «сейчас» актуальным
  useEffect(() => {
    if (!open || zone !== 'programmes') return
    setNowTs(Date.now())
    const timer = window.setInterval(() => setNowTs(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [open, zone])

  // для выбранного канала нужны вчерашние записи (архив) и сегодняшние
  useEffect(() => {
    if (!open || zone !== 'programmes' || !scheduleChannel) return
    void ensureEpg(scheduleChannel, new Date(yesterdayStart))
    void ensureEpg(scheduleChannel, new Date(todayStart))
  }, [open, zone, scheduleChannel, ensureEpg, yesterdayStart, todayStart])

  // только уже начавшиеся передачи: прошедшие — из архива, текущая — с начала
  const scheduleProgrammes = useMemo(() => {
    if (!scheduleChannel) return [] as Programme[]
    const seen = new Set<string>()
    const list: Programme[] = []
    for (const key of [prevKey, todayKey]) {
      const day = epgMap.get(key)
      if (!day) continue
      for (const p of day.programmes) {
        if (p.start > nowTs) continue
        const id = `${p.start}|${p.id}`
        if (seen.has(id)) continue
        seen.add(id)
        list.push(p)
      }
    }
    return list.sort((a, b) => a.start - b.start)
  }, [scheduleChannel, prevKey, todayKey, epgMap, nowTs])

  const scheduleLoading = Boolean(scheduleChannel) && scheduleProgrammes.length === 0 &&
    ((!epgMap.has(prevKey) && !epgSettled.has(prevKey)) ||
     (!epgMap.has(todayKey) && !epgSettled.has(todayKey)))

  // по умолчанию выделяем то, что человек реально смотрит сейчас: выбранную
  // запись из архива, а если её нет — текущую передачу прямого эфира
  const playingIndex = scheduleChannel && playingProgramme && scheduleChannel.id === currentId
    ? scheduleProgrammes.findIndex((p) => p.start === playingProgramme.start && p.stop === playingProgramme.stop)
    : -1
  const currentProgIndex = scheduleProgrammes.findIndex((p) => p.start <= nowTs && p.stop > nowTs)
  const defaultProgIndex = playingIndex >= 0
    ? playingIndex
    : currentProgIndex >= 0
      ? currentProgIndex
      : Math.max(0, scheduleProgrammes.length - 1)
  const progCursor = scheduleProgrammes.length === 0
    ? 0
    : progIndex === null
      ? defaultProgIndex
      : Math.min(Math.max(0, progIndex), scheduleProgrammes.length - 1)

  useEffect(() => {
    if (!open || zone !== 'programmes' || !scheduleProgrammes.length) return
    progListRef.current?.querySelectorAll('[data-programme]')[progCursor]?.scrollIntoView({ block: 'nearest' })
  }, [open, zone, progCursor, scheduleProgrammes.length])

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
   * Само нажатие (Enter/OK) даёт onSelect/onSelectProgramme; «назад» из
   * программ возвращает к списку каналов, из списка — закрывает экран.
   */
  const handleKey = (key: string): boolean => {
    if (zone === 'programmes') {
      if (key === 'ArrowLeft' || key === 'Escape' || key === 'GoBack' || key === 'BrowserBack' || key === 'Back') {
        setZone('channels')
        setProgIndex(null)
        return true
      }
      if (key === 'ArrowUp') {
        if (scheduleProgrammes.length) setProgIndex(Math.max(0, progCursor - 1))
        return true
      }
      if (key === 'ArrowDown') {
        if (scheduleProgrammes.length) setProgIndex(Math.min(scheduleProgrammes.length - 1, progCursor + 1))
        return true
      }
      if (key === 'Enter' || key === ' ') {
        const programme = scheduleProgrammes[progCursor]
        if (programme && scheduleChannel) onSelectProgramme(scheduleChannel, programme)
        return true
      }
      return false
    }
    if (zone === 'categories') {
      if (key === 'ArrowUp') { setCatIndex((i) => Math.max(0, i - 1)); setRowIndex(0); return true }
      if (key === 'ArrowDown') { setCatIndex((i) => Math.min(cats.length - 1, i + 1)); setRowIndex(0); return true }
      if (key === 'ArrowRight' || key === 'Enter' || key === ' ') { setZone('channels'); return true }
      return false
    }
    if (key === 'ArrowUp') { setRowIndex((i) => Math.max(0, i - 1)); return true }
    if (key === 'ArrowDown') { setRowIndex((i) => Math.min(Math.max(0, rows.length - 1), i + 1)); return true }
    if (key === 'ArrowLeft') { setZone('categories'); return true }
    if (key === 'ArrowRight') {
      if (!rows.length) return false
      setProgIndex(null)
      setNowTs(Date.now())
      setZone('programmes')
      return true
    }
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
    <>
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
                onClick={() => { setCatIndex(i); setRowIndex(0); setProgIndex(null); setZone('channels') }}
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
            const selected = i === rowIndex && zone !== 'categories'
            const focused = i === rowIndex && zone === 'channels'
            return (
              <div
                key={c.id}
                data-row={c.id}
                onClick={() => { setRowIndex(i); setProgIndex(null); setZone('channels'); onSelect(c) }}
                className={`mx-[0.35em] my-[0.08em] flex cursor-pointer items-center gap-[0.6em] rounded-[0.55em] px-[0.6em] py-[0.3em] transition-colors ${
                  selected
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

      {/* компактная панель передач выбранного канала: открывается по → */}
      {zone === 'programmes' && scheduleChannel && (
        <div
          className="absolute inset-y-0 left-[30%] flex w-[32%] max-w-[32em] flex-col border-r border-surface-3 bg-surface-1/95 pb-[2rem] backdrop-blur-sm"
          role="dialog"
          aria-label={t('channelSchedule')}
          data-schedule
        >
          <div className="flex shrink-0 items-center gap-[0.6em] border-b border-surface-3 px-[0.8em] py-[0.45em]">
            <ChannelLogo channel={scheduleChannel} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.95em] font-semibold leading-tight text-ink-1">{scheduleChannel.name}</p>
              <p className="truncate text-[0.72em] leading-tight text-ink-3">{t('channelSchedule')}</p>
            </div>
          </div>
          <div ref={progListRef} className="min-h-0 flex-1 overflow-y-auto py-[0.2em]">
            {scheduleLoading && (
              <p className="animate-pulse p-[0.9em] text-[0.9em] text-ink-2">{t('loadingSchedule')}</p>
            )}
            {!scheduleLoading && !scheduleProgrammes.length && (
              <p className="p-[0.9em] text-[0.9em] text-ink-2">{t('scheduleUnavailable')}</p>
            )}
            {!scheduleLoading && scheduleProgrammes.map((p, i) => {
              const dayStart = startOfDay(p.start)
              const showDay = i === 0 || startOfDay(scheduleProgrammes[i - 1].start) !== dayStart
              const isNow = p.start <= nowTs && p.stop > nowTs
              const focused = i === progCursor
              return (
                <Fragment key={`${p.start}|${p.id}`}>
                  {showDay && (
                    <p className="px-[0.85em] pb-[0.15em] pt-[0.55em] text-[0.72em] font-semibold uppercase tracking-[0.08em] text-ink-3">
                      {dayStart === todayStart ? t('today') : dayStart === yesterdayStart ? t('yesterday') : fmtDay(p.start)}
                    </p>
                  )}
                  <button
                    type="button"
                    data-programme={p.id}
                    onClick={() => onSelectProgramme(scheduleChannel, p)}
                    className={`flex w-full items-center gap-[0.6em] px-[0.85em] py-[0.38em] text-left transition-colors ${
                      focused
                        ? 'bg-gradient-to-r from-ink-1/15 via-ink-1/10 to-transparent ring-1 ring-inset ring-ink-1/35'
                        : ''
                    }`}
                  >
                    <span className={`shrink-0 font-mono text-[0.8em] tabular-nums ${isNow ? 'text-ink-1' : 'text-ink-3'}`}>
                      {fmtTime(p.start)}
                    </span>
                    <span className={`min-w-0 flex-1 truncate text-[0.95em] ${isNow ? 'font-semibold text-ink-1' : 'text-ink-1/85'}`}>
                      {p.title}
                    </span>
                    {p.ageRating ? <span className="shrink-0 text-[0.72em] text-ink-3">{p.ageRating}+</span> : null}
                  </button>
                </Fragment>
              )
            })}
          </div>
        </div>
      )}
    </>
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
