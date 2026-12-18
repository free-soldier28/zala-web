import { useEffect, useMemo, useRef, useState } from 'react'
import { epgKeyFor, useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import type { Programme } from '../api'
import { fmtDay, fmtTime, useLang, useT } from '../i18n'

const HOUR_PX = 160 // ширина одного часа в px
const DAYS = 7

export function EpgPage() {
  const t = useT()
  // при смене языка программу нужно запросить заново — даже если каналы те же
  const lang = useLang((s) => s.lang)
  const channels = useChannels((s) => s.channels)
  const ensureEpg = useChannels((s) => s.ensureEpg)
  const load = useChannels((s) => s.load)
  const setChannel = usePlayer((s) => s.setChannel)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const [dayOffset, setDayOffset] = useState(0)
  const [nowTs, setNowTs] = useState(Date.now())
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowsRef = useRef<HTMLDivElement>(null)
  const nowLineRef = useRef<HTMLDivElement>(null)

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const t = window.setInterval(() => setNowTs(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])

  const baseDate = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  const date = useMemo(() => {
    const d = new Date(baseDate)
    d.setDate(d.getDate() + dayOffset)
    return d
  }, [baseDate, dayOffset])

  const dayStart = date.getTime()
  const isToday = dayOffset === 0

  // программная сетка: строки читают уже загруженный EPG из стора
  const epgMap = useChannels((s) => s.epgByChannelDate)
  const epgSettled = useChannels((s) => s.epgSettled)
  const rows = useMemo(
    () =>
      channels.map((ch) => {
        const key = epgKeyFor(ch.id, date)
        const day = epgMap.get(key)
        return {
          channel: ch,
          programmes: day?.programmes ?? [],
          // строка ещё не грузилась — покажем заглушку вместо пустоты
          pending: !day && !epgSettled.has(key),
        }
      }),
    [channels, date, epgMap, epgSettled],
  )

  // --- подгрузка программы только для видимых строк + текущего канала ---
  const visibleIds = useRef(new Set<string>())
  const [visibleTick, setVisibleTick] = useState(0)

  useEffect(() => {
    const root = scrollRef.current
    const nodes = rowsRef.current?.querySelectorAll<HTMLElement>('[data-channel-id]')
    if (!root || !nodes?.length) return

    const io = new IntersectionObserver(
      (entries) => {
        let changed = false
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.channelId
          if (!id) continue
          if (entry.isIntersecting) {
            if (!visibleIds.current.has(id)) { visibleIds.current.add(id); changed = true }
          } else if (visibleIds.current.delete(id)) {
            changed = true
          }
        }
        if (changed) setVisibleTick((v) => v + 1)
      },
      // запас в экран вниз/вверх, чтобы скролл не упирался в пустые строки
      { root, rootMargin: '360px 0px' },
    )

    nodes.forEach((node) => io.observe(node))
    return () => io.disconnect()
  }, [channels])

  useEffect(() => {
    if (!channels.length) return
    const ids = [...visibleIds.current]
    // текущий канал — в приоритете и даже если он за пределами экрана
    if (currentChannelId && !ids.includes(currentChannelId)) ids.unshift(currentChannelId)
    if (!ids.length) return

    const byId = new Map(channels.map((c) => [c.id, c]))
    let cancelled = false
    let index = 0

    const worker = async () => {
      while (!cancelled && index < ids.length) {
        const ch = byId.get(ids[index++])
        if (ch) ensureEpg(ch, date)
        await new Promise((r) => setTimeout(r, 50))
      }
    }
    void worker()
    void worker()

    return () => { cancelled = true }
  }, [visibleTick, channels, date, currentChannelId, ensureEpg, lang])

  // на мобильных колонка каналов уже, часы чуть компактнее
  const [colW, setColW] = useState(220)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)')
    const apply = () => setColW(mq.matches ? 220 : 128)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])

  // автоскролл к «сейчас» (учитывая липкую колонку каналов)
  useEffect(() => {
    if (!isToday || !nowLineRef.current || !scrollRef.current) return
    const left = nowLineRef.current.offsetLeft
    scrollRef.current.scrollTo({ left: Math.max(0, left - colW - 40) })
  }, [isToday, dayOffset, rows.length, colW])

  const hours = Array.from({ length: 24 }, (_, i) => i)

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 sm:gap-4">
      {/* выбор дня — горизонтальный скролл на телефоне */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"> 
        {Array.from({ length: DAYS }, (_, i) => {
          const d = new Date(baseDate)
          d.setDate(d.getDate() + i)
          const label = i === 0 ? t('today') : i === 1 ? t('tomorrow') : fmtDay(d.getTime())
          return (
            <button
              key={i}
              onClick={() => setDayOffset(i)}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs transition sm:py-1.5 ${
                dayOffset === i
                  ? 'border-surface-3 bg-surface-2 font-semibold text-ink-1'
                  : 'border-surface-3/60 bg-surface-1 text-ink-2 hover:bg-surface-2 hover:text-ink-1'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
        <div ref={scrollRef} className="h-full overflow-auto">
          <div style={{ width: colW + 24 * HOUR_PX + 40 }}>
            {/* шапка с часами */}
            <div className="sticky top-0 z-20 flex border-b border-surface-2 bg-surface-1">
              <div className="sticky left-0 z-10 shrink-0 bg-surface-1 shadow-[2px_0_8px_rgba(0,0,0,0.35)]" style={{ width: colW }} />
              {hours.map((h) => (
                <div key={h} style={{ width: HOUR_PX }} className="shrink-0 px-2 py-2.5 text-[11px] tabular-nums text-ink-3">
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* строки каналов — relative: линия «сейчас» живёт внутри сетки, а не на всю страницу */}
            <div ref={rowsRef} className="relative">
              {rows.map(({ channel, programmes, pending }) => (
                <div key={channel.id} data-channel-id={channel.id} className="flex border-b border-surface-2 last:border-0">
                  {/* колонка канала */}
                  <div className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-surface-2 bg-surface-1 px-2 py-2 shadow-[2px_0_8px_rgba(0,0,0,0.35)] sm:gap-3 sm:px-3" style={{ width: colW }}>
                    <ChannelLogo channel={channel} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink-1">{channel.name}</p>
                      <p className="text-[11px] text-ink-3">{channel.genre}</p>
                    </div>
                  </div>

                  {/* лента передач */}
                  <div className="relative flex h-14 shrink-0" style={{ width: 24 * HOUR_PX }}>
                    {pending && (
                      <div className="absolute inset-x-2 top-1.5 bottom-1.5 animate-pulse rounded-lg bg-surface-2/50" />
                    )}
                    {programmes.map((p: Programme) => {
                      const left = ((p.start - dayStart) / 3_600_000) * HOUR_PX
                      const width = ((p.stop - p.start) / 3_600_000) * HOUR_PX
                      if (p.stop <= dayStart) return null
                      const isNow = p.start <= nowTs && p.stop > nowTs
                      const widthOf = Math.max(width, 40)
                      return (
                        <button
                          key={p.id}
                          // клик по уже прошедшей передаче — включаем её из архива
                          onClick={() => {
                            const fromArchive = p.stop <= Date.now()
                            setChannel(channel.id, fromArchive ? p.start : null, !channel.adult)
                            // архив смотрим в плеере — ведём туда
                            if (fromArchive) window.location.hash = '#/player'
                          }}
                          style={{ left: Math.max(0, left) + 1, width: widthOf - 2 }}
                          className={`absolute top-1.5 bottom-1.5 truncate rounded-lg px-2.5 text-left text-xs transition ${
                            isNow
                              ? 'bg-surface-2 font-semibold text-ink-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]'
                              : 'bg-surface-2/70 text-ink-2 hover:bg-surface-2 hover:text-ink-1'
                          }`}
                          title={`${fmtTime(p.start)}–${fmtTime(p.stop)} ${p.title}`}
                        >
                          <span className="mr-1.5 tabular-nums opacity-60">{fmtTime(p.start)}</span>
                          {p.title}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}

              {/* индикатор «сейчас» — единственный цветной элемент, внутри сетки */}
              {isToday && (
                <div
                  ref={nowLineRef}
                  className="pointer-events-none absolute inset-y-0 z-[5] w-[1.5px] bg-live shadow-[0_0_8px_rgba(229,96,79,0.5)]"
                  style={{ left: colW + ((nowTs - dayStart) / 3_600_000) * HOUR_PX }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
