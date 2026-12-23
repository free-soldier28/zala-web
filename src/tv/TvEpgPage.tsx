import { useEffect, useMemo, useRef, useState } from 'react'
import type { Programme } from '../api'
import { epgKeyFor, useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import { fmtDay, fmtTime, useT } from '../i18n'
import { tvKey } from './keys'
import { setTimeshiftFor } from './playback'

const HOUR_PX = 160
const ROW_H = 112 // высота строки канала в px
const DAYS = 7

/**
 * Страница программы передач под пульт: та же сетка, что в обычном режиме,
 * но строки выше, у выбранной передачи рамка, клавиши листают каналы и время.
 * ↑ с первой строки — переключение дня, OK — смотреть, «назад» — к просмотру.
 */
export function TvEpgPage() {
  const t = useT()
  const channels = useChannels((s) => s.channels)
  const epgMap = useChannels((s) => s.epgByChannelDate)
  const ensureEpg = useChannels((s) => s.ensureEpg)
  const load = useChannels((s) => s.load)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  const [dayOffset, setDayOffset] = useState(0)
  const [rowIndex, setRowIndex] = useState(0)
  const [focus, setFocus] = useState<{ row: number; p: Programme | null }>({ row: 0, p: null })
  const [nowTs, setNowTs] = useState(Date.now())
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<Array<HTMLDivElement | null>>([])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const rows = useMemo(() => channels.filter((c) => !c.adult), [channels])

  const date = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() + dayOffset)
    return d
  }, [dayOffset])
  const dayStart = date.getTime()
  const isToday = dayOffset === 0

  // ленивая подгрузка программы для видимых строк
  useEffect(() => {
    if (!rows.length) return
    const from = Math.max(0, rowIndex - 3)
    const to = Math.min(rows.length - 1, rowIndex + 4)
    const ids = new Set<string>()
    for (let i = from; i <= to; i++) ids.add(rows[i].id)
    if (currentChannelId) ids.add(currentChannelId)
    for (const id of ids) {
      const ch = rows.find((c) => c.id === id)
      if (ch) void ensureEpg(ch, date)
    }
  }, [rows, rowIndex, date, currentChannelId, ensureEpg])

  // автоскролл к «сейчас» при открытии «сегодня»
  useEffect(() => {
    if (!isToday || !scrollRef.current) return
    const left = ((nowTs - dayStart) / 3_600_000) * HOUR_PX
    scrollRef.current.scrollTo({ left: Math.max(0, left - 200) })
  }, [isToday, dayStart, nowTs])

  // курсор всегда виден по вертикали
  useEffect(() => {
    rowRefs.current[rowIndex]?.scrollIntoView({ block: 'nearest' })
  }, [rowIndex, rows.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = tvKey(e)
      if (!key) return
      if (e.repeat && key !== 'up' && key !== 'down' && key !== 'left' && key !== 'right') return

      if (key === 'down') { e.preventDefault(); setRowIndex((i) => Math.min(Math.max(0, rows.length - 1), i + 1)); return }
      if (key === 'up') {
        e.preventDefault()
        if (rowIndex === 0) setDayOffset((d) => Math.min(DAYS - 1, d + 1)) // вверх из первой строки — дни
        else setRowIndex((i) => i - 1)
        return
      }
      if (key === 'left' || key === 'right') {
        e.preventDefault()
        const delta = (key === 'right' ? 1 : -1) * 30 * 60_000 // шаг полчаса
        setFocus((f) => {
          const row = rows[rowIndex]
          if (!row) return f
          const day = epgMap.get(epgKeyFor(row.id, date))
          if (!day?.programmes.length) return f
          const baseTs = f.p ? f.p.start + delta : nowTs
          const p = day.programmes.find((x) => x.start <= baseTs && x.stop > baseTs)
            ?? day.programmes.find((x) => x.stop > baseTs)
          return { row: rowIndex, p: p ?? null }
        })
        return
      }
      if (key === 'ok' || key === 'playpause') {
        e.preventDefault()
        const row = rows[rowIndex]
        if (!row) return
        const p = focus.row === rowIndex && focus.p ? focus.p : undefined
        if (p) {
          setChannel(row.id, p.start, !row.adult) // смотреть с момента передачи
          setTimeshiftFor(p.start)
        } else {
          setChannel(row.id, null, !row.adult)
        }
        window.location.hash = '#/player'
        return
      }
      if (key === 'back') { e.preventDefault(); window.location.hash = '#/player' }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, rowIndex, date, dayOffset, epgMap, nowTs, focus, setChannel])

  const dayLabel = (i: number, d: Date) => (i === 0 ? t('today') : i === 1 ? t('tomorrow') : fmtDay(d.getTime()))

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {/* дни */}
      <div className="flex shrink-0 gap-[0.5em] overflow-x-auto px-[2%] pt-[2%] text-[1.1em]">
        {Array.from({ length: DAYS }, (_, i) => {
          const d = new Date(date)
          d.setDate(d.getDate() - dayOffset + i)
          return (
            <button
              key={i}
              onClick={() => setDayOffset(i)}
              className={`shrink-0 rounded-[0.4em] border border-surface-3 px-[0.8em] py-[0.3em] ${
                dayOffset === i ? 'bg-ink-1 font-semibold text-surface' : 'bg-surface-2 text-ink-2'
              }`}
            >
              {dayLabel(i, d)}
            </button>
          )
        })}
      </div>

      {/* сетка */}
      <div ref={scrollRef} className="mt-[0.6em] min-h-0 flex-1 overflow-auto">
        <div style={{ width: 200 + 24 * HOUR_PX + 40 }}>
          {/* шапка с часами */}
          <div className="sticky top-0 z-20 flex bg-surface">
            <div className="sticky left-0 z-10 shrink-0 bg-surface" style={{ width: 200 }} />
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} style={{ width: HOUR_PX }} className="shrink-0 px-2 py-1 text-[0.95em] text-ink-3">
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* строки каналов */}
          <div className="relative">
            {rows.map((channel, i) => {
              const key = epgKeyFor(channel.id, date)
              const day = epgMap.get(key)
              const pending = !day
              const programmes = day?.programmes ?? []
              return (
                <div
                  key={channel.id}
                  ref={(el) => { rowRefs.current[i] = el }}
                  className={`flex border-b border-surface-3 ${i === rowIndex ? 'bg-surface-2' : ''}`}
                  style={{ height: ROW_H }}
                  data-channel-id={channel.id}
                >
                  {/* колонка канала */}
                  <div
                    className={`sticky left-0 z-10 flex shrink-0 items-center gap-[0.6em] px-[0.8em] ${
                      i === rowIndex ? 'bg-surface-2' : 'bg-surface'
                    }`}
                    style={{ width: 200 }}
                  >
                    <ChannelLogo channel={channel} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[1.05em] text-ink-1">{channel.name}</span>
                  </div>

                  {/* лента передач */}
                  <div className="relative shrink-0" style={{ width: 24 * HOUR_PX }}>
                    {pending && <div className="absolute inset-x-2 top-1/2 h-1 animate-pulse rounded bg-surface-3" />}
                    {programmes.map((p) => {
                      const left = ((p.start - dayStart) / 3_600_000) * HOUR_PX
                      const width = ((p.stop - p.start) / 3_600_000) * HOUR_PX
                      if (p.stop <= dayStart) return null
                      const isNow = p.start <= nowTs && p.stop > nowTs
                      const isFocused = i === rowIndex && focus.row === i && focus.p === p
                      return (
                        <button
                          key={p.id}
                          onClick={() => {
                            setChannel(channel.id, p.start, !channel.adult)
                            setTimeshiftFor(p.start)
                            window.location.hash = '#/player'
                          }}
                          style={{ left: Math.max(0, left) + 1, width: Math.max(width, 40) - 2 }}
                          className={`absolute top-[8px] bottom-[8px] overflow-hidden truncate rounded-[0.4em] px-[0.6em] text-left text-[1em] transition ${
                            isFocused
                              ? 'bg-ink-1 font-semibold text-surface ring-4 ring-ink-1'
                              : isNow
                                ? 'bg-surface-3 font-semibold text-ink-1'
                                : 'bg-surface-2 text-ink-2'
                          }`}
                          title={`${fmtTime(p.start)}–${fmtTime(p.stop)} ${p.title}`}
                        >
                          <span className="mr-[0.4em] font-mono tabular-nums opacity-60">{fmtTime(p.start)}</span>
                          {p.title}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* линия «сейчас» */}
          {isToday && (
            <div
              className="pointer-events-none absolute inset-y-0 w-[2px] bg-live"
              style={{ left: 200 + ((nowTs - dayStart) / 3_600_000) * HOUR_PX }}
            />
          )}
        </div>
      </div>

      <p className="shrink-0 px-[2%] py-[1%] text-[0.95em] text-ink-3">{t('hintEpg')}</p>
    </div>
  )
}
