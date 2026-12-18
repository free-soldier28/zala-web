import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { epgKeyFor, useChannels } from '../store/channels'
import { useFavorites } from '../store/favorites'
import { usePlayer } from '../store/player'
import { measureArchiveDepth, readArchiveDepth } from '../api/real/archive'
import type { Programme } from '../api'
import { VideoPlayer } from '../components/player/VideoPlayer'
import { ChannelPanel } from '../components/channels/ChannelPanel'
import { ChannelLogo } from '../components/channels/ChannelLogo'
import { fmtTime, useLang, useT } from '../i18n'

/** Скелетон строк, пока программа канала в пути. */
function PendingLines({ widths }: { widths: string[] }) {
  return (
    <div className="space-y-1.5">
      {widths.map((w, i) => (
        <div
          key={i}
          className={`animate-pulse rounded bg-surface-3/70 ${i === 0 ? 'h-3.5' : 'h-3'}`}
          style={{ width: w }}
        />
      ))}
    </div>
  )
}

export function PlayerPage() {
  const channels = useChannels((s) => s.channels)
  const ensureEpg = useChannels((s) => s.ensureEpg)
  const load = useChannels((s) => s.load)
  const epgMap = useChannels((s) => s.epgByChannelDate)
  const epgSettled = useChannels((s) => s.epgSettled)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  const timeshiftStart = usePlayer((s) => s.timeshiftStart)
  const setTimeshift = usePlayer((s) => s.setTimeshift)
  // стабильная ссылка: плеер зовёт её при возврате в эфир
  const clearTimeshift = useCallback(() => setTimeshift(null), [setTimeshift])
  const favorites = useFavorites((s) => s.ids)
  const toggleFavorite = useFavorites((s) => s.toggle)
  const [nowTs, setNowTs] = useState(Date.now())
  const [sheetOpen, setSheetOpen] = useState(false)
  const t = useT()
  // при смене языка программу нужно запросить заново — даже если канал тот же
  const lang = useLang((s) => s.lang)

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => { void load() }, [load])

  // проверяем сохранённый канал один раз при старте: он мог исчезнуть из списка
  // или оказаться «для взрослых» (такие мы не запоминаем, но старая запись могла остаться)
  const validatedRef = useRef(false)
  useEffect(() => {
    if (!channels.length) return
    const current = channels.find((c) => c.id === currentChannelId)
    if (current && !current.adult) { validatedRef.current = true; return }
    // взрослый канал, выбранный пользователем, — норма; из старого хранилища — заменяем
    if (current && validatedRef.current) return
    validatedRef.current = true
    const fallback = channels.find((c) => !c.adult) ?? channels[0]
    setChannel(fallback.id)
  }, [currentChannelId, channels, setChannel])

  const channel = channels.find((c) => c.id === currentChannelId)

  // программа нужна за три дня: вчера — для перемотки по архиву через полночь,
  // завтра — чтобы «Далее» работало, когда идёт последняя передача дня
  const dayDates = useMemo(() => {
    const base = new Date(nowTs)
    const shift = (delta: number) => {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta)
      d.setHours(0, 0, 0, 0)
      return d
    }
    return { prev: shift(-1), today: shift(0), next: shift(1) }
  }, [nowTs])

  useEffect(() => {
    if (!channel || channel.source !== 'real') return
    void ensureEpg(channel, dayDates.prev)
    void ensureEpg(channel, dayDates.next)
  }, [channel, dayDates, ensureEpg, lang])

  // подписка на epgMap обязательна: иначе программа, пришедшая из сети,
  // не отрисуется до следующего тика таймера (выглядело как «долго грузится»)
  const epgKey = channel ? epgKeyFor(channel.id, new Date()) : ''
  const day = channel ? (epgMap.get(epgKey) ?? ensureEpg(channel, new Date())) : undefined
  const epgPending = Boolean(channel) && !day && !epgSettled.has(epgKey)
  const prevDay = channel ? epgMap.get(epgKeyFor(channel.id, dayDates.prev)) : undefined
  const nextDay = channel ? epgMap.get(epgKeyFor(channel.id, dayDates.next)) : undefined

  const programmes = [
    ...(prevDay?.programmes ?? []),
    ...(day?.programmes ?? []),
    ...(nextDay?.programmes ?? []),
  ]
  const now = programmes.find((p) => p.start <= nowTs && p.stop > nowTs)
  const next = programmes.find((p) => p.start > nowTs)
  const restOfDay = programmes.filter((p) => p.stop > nowTs).slice(1, 8)

  // реальная глубина архива у каждого канала своя — измеряем по потоку и кэшируем
  const [archiveDepth, setArchiveDepth] = useState<number | undefined>(undefined)
  useEffect(() => {
    if (!channel || channel.source !== 'real') { setArchiveDepth(undefined); return }
    let alive = true
    setArchiveDepth(readArchiveDepth(channel.id))
    void measureArchiveDepth(channel.id, channel.streamUrl).then((sec) => {
      if (alive) setArchiveDepth(sec)
    })
    return () => { alive = false }
  }, [channel?.id, channel?.source, channel?.streamUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!channel) {
    return <div className="grid h-full place-items-center text-ink-3">{t('loadingChannels')}</div>
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 lg:grid lg:grid-cols-[340px_1fr] lg:gap-6">
      {/* десктоп: постоянная панель каналов */}
      <aside className="order-2 hidden min-h-0 lg:order-1 lg:block">
        <div className="h-full rounded-2xl bg-surface-1 p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
          <ChannelPanel />
        </div>
      </aside>

      {/* мобильные: шторка каналов */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-label={t('channelList')}>
          <button
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            aria-label={t('closeChannelList')}
            onClick={() => setSheetOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 top-16 flex flex-col rounded-t-2xl bg-surface p-4 pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-surface-3" />
            <div className="min-h-0 flex-1" onClick={(e) => {
              // закрываем шторку после выбора канала, но не после нажатия на сердечко
              const target = e.target as HTMLElement
              if (!target.closest('[data-channel]')) return
              if (target.closest('[data-no-close]')) return
              setSheetOpen(false)
            }}>
              <ChannelPanel />
            </div>
          </div>
        </div>
      )}

      <main className="order-1 min-h-0 min-w-0 space-y-4 overflow-y-auto pr-1 sm:space-y-6 lg:order-2">
        {/* мобильная кнопка выбора канала */}
        <div className="flex items-stretch gap-2 lg:hidden">
          <button
            onClick={() => setSheetOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl bg-surface-1 p-3 text-left shadow-[inset_0_0_0_1px_theme(colors.surface-3)] active:bg-surface-2"
          >
            <ChannelLogo channel={channel} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink-1">{channel.name}</span>
              <span className="block truncate text-xs text-ink-3">
                {now ? `${fmtTime(now.start)} ${now.title}` : epgPending ? t('loadingSchedule') : t('channels')}
              </span>
            </span>
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 fill-none stroke-ink-3" strokeWidth="2">
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {/* избранное текущего канала — в мобильном виде иначе до него не добраться */}
          <button
            type="button"
            onClick={() => toggleFavorite(channel.id)}
            aria-label={favorites.includes(channel.id) ? t('removeFromFavorites') : t('addFavorite')}
            aria-pressed={favorites.includes(channel.id)}
            className={`grid w-12 shrink-0 place-items-center rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)] transition active:scale-95 active:bg-surface-2 ${
              favorites.includes(channel.id) ? 'text-live' : 'text-ink-3'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill={favorites.includes(channel.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
              <path d="m12 21-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21z" />
            </svg>
          </button>
        </div>

        <VideoPlayer
          src={channel.streamUrl}
          title={channel.name}
          subtitle={now ? `${fmtTime(now.start)}–${fmtTime(now.stop)} · ${now.title}` : undefined}
          forceLive={channel.source === 'real'}
          archiveSeconds={archiveDepth}
          programmes={programmes}
          startAt={timeshiftStart}
          onLive={clearTimeshift}
        />

        {/* Сейчас / Далее */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-highlight p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-2">{t('now')}</p>
            {epgPending ? (
              <PendingLines widths={['62%', '38%']} />
            ) : (
              <div className="flex gap-3">
                {now?.imageUrl && (
                  <img
                    src={now.imageUrl}
                    alt=""
                    loading="lazy"
                    className="h-16 w-24 shrink-0 rounded-lg bg-surface-2 object-cover"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                  />
                )}
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink-1">{now?.title ?? '—'}</p>
                  {now && <p className="mt-0.5 text-sm tabular-nums text-ink-3">{fmtTime(now.start)} – {fmtTime(now.stop)}</p>}
                  {now?.description && (
                    <p className="mt-1 line-clamp-2 text-xs leading-snug text-ink-2">{now.description}</p>
                  )}
                  {/* передача уже началась — можно включить с начала (архив) */}
                  {now && channel.source === 'real' && nowTs - now.start > 60_000 && (archiveDepth === undefined || nowTs - now.start < archiveDepth * 1000) && (
                    <button
                      onClick={() => setTimeshift(now.start)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)] transition hover:bg-surface-3 active:scale-95"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg>
                      {t('fromStart')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="rounded-xl bg-surface-1 p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-3">{t('next')}</p>
            {epgPending ? (
              <PendingLines widths={['54%', '34%']} />
            ) : (
              <>
                <p className="text-[13px] font-semibold text-ink-1">{next?.title ?? '—'}</p>
                {next && <p className="mt-0.5 text-sm tabular-nums text-ink-3">{fmtTime(next.start)} – {fmtTime(next.stop)}</p>}
              </>
            )}
          </div>
        </div>

        {/* Программа дня */}
        <section>
          <h2 className="mb-3 flex items-center gap-3 text-[13px] font-semibold uppercase tracking-wider text-ink-3">
            {t('channelSchedule')}
            <span className="flex items-center gap-2 normal-case tracking-normal">
              <ChannelLogo channel={channel} size="sm" />
              <span className="font-medium text-ink-1">{channel.name}</span>
            </span>
          </h2>
          <div className="overflow-hidden rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            {epgPending && (
              <div className="space-y-3 px-4 py-3">
                {[68, 54, 61, 47].map((w, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <span className="h-3 w-10 shrink-0 animate-pulse rounded bg-surface-3/70" />
                    <span className="h-3 animate-pulse rounded bg-surface-2" style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
            )}
            {!epgPending && !restOfDay.length && (
              <p className="px-4 py-6 text-center text-sm text-ink-3">{t('scheduleUnavailable')}</p>
            )}
            {restOfDay.map((p, i) => (
              <ProgrammeRow key={p.id} p={p} highlighted={i === 0} />
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}

/** Строка программы: название + жанр/рейтинг, описание раскрывается по клику. */
function ProgrammeRow({ p, highlighted }: { p: Programme; highlighted?: boolean }) {
  const [open, setOpen] = useState(false)
  const t = useT()
  // жанр-заглушку («Общие» для передач без жанра в API) не показываем
  const generic = t('general')
  const hasDetails = Boolean(p.description || (p.genre && p.genre !== generic))

  return (
    <div
      className={`border-t border-surface-2 first:border-0 hover:bg-surface-2 ${
        highlighted ? 'bg-highlight' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => hasDetails && setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex w-full items-baseline gap-4 px-4 py-2.5 text-left ${hasDetails ? 'cursor-pointer' : 'cursor-default'}`}
      >
        <span className="w-12 shrink-0 text-sm tabular-nums text-ink-3">{fmtTime(p.start)}</span>
        <span className={`min-w-0 flex-1 truncate text-sm ${highlighted ? 'font-semibold text-ink-1' : 'text-ink-2'}`}>
          {p.title}
        </span>
        {p.genre && p.genre !== generic && (
          <span className="hidden max-w-40 shrink-0 truncate text-xs text-ink-3 sm:inline" title={p.genre}>
            {p.genre}
          </span>
        )}
        {p.ageRating ? <span className="shrink-0 text-xs text-ink-3">{p.ageRating}+</span> : <span className="w-4 shrink-0" />}
        {hasDetails && (
          <svg
            viewBox="0 0 24 24"
            className={`h-3.5 w-3.5 shrink-0 fill-none stroke-ink-3 transition-transform ${open ? 'rotate-180' : ''}`}
            strokeWidth="2.2"
          >
            <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      {open && (p.description || p.imageUrl) && (
        <div className="flex gap-4 px-4 pb-3 pl-20">
          {p.imageUrl && (
            <img
              src={p.imageUrl}
              alt=""
              loading="lazy"
              className="h-20 w-32 shrink-0 rounded-lg bg-surface-2 object-cover"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
          )}
          {p.description && (
            <p className="min-w-0 text-[13px] leading-relaxed text-ink-2">{p.description}</p>
          )}
        </div>
      )}
    </div>
  )
}
