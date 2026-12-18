import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import type { Channel, Programme } from '../api'
import { useFavorites } from '../store/favorites'
import { fmtTime, useT } from '../i18n'
import { cycleIndex } from './nav'
import type { PlayerApi } from '../components/player/VideoPlayer'

interface Props {
  api: PlayerApi
  /** куда панель отдаёт свой разбор клавиш (императивный handle) */
  apiRef: MutableRefObject<{ handleKey(key: string): boolean } | null>
  channel: Channel
  /** записи канала за три дня — «с начала» берём отсюда */
  programmes: Programme[]
  onOpenChannels(): void
  onOpenProgramme(): void
  onOpenMenu(): void
}

/**
 * Панель управления плеером: одна строка кнопок + шкала передачи.
 * Кнопки выбираются ←→, OK нажимает. Закрывается «назад» или повторным OK на видео.
 */
export function ControlBar({ api, apiRef, channel, programmes, onOpenChannels, onOpenProgramme, onOpenMenu }: Props) {
  const t = useT()
  const [btn, setBtn] = useState(0)
  const favorites = useFavorites((s) => s.ids)
  const toggleFavorite = useFavorites((s) => s.toggle)

  const isFav = favorites.includes(channel.id)
  const actions: Array<{ id: string; label: string; icon?: ReactNode; run: () => void; disabled?: boolean; active?: boolean }> = [
    {
      id: 'rewind60',
      label: t('back60'),
      icon: (
        <svg viewBox="0 0 24 24" className="h-[1.2em] w-[1.2em] fill-current" aria-hidden>
          <path d="M11 18V6l-8.5 6L11 18zm9.5 0V6L12 12l8.5 6z" />
        </svg>
      ),
      run: () => api.stepArchive(-60),
      disabled: !api.archiveAvailable,
    },
    { id: 'play', label: api.playing ? t('pause') : t('play'), run: api.togglePlay },
    {
      id: 'forward60',
      label: t('forward60'),
      icon: (
        <svg viewBox="0 0 24 24" className="h-[1.2em] w-[1.2em] fill-current" aria-hidden>
          <path d="M13 6v12l8.5-6L13 6zM3.5 6v12l8.5-6-8.5-6z" />
        </svg>
      ),
      run: () => api.stepArchive(60),
      disabled: !api.archiveAvailable,
    },
    { id: 'fromStart', label: t('fromStart'), run: () => { const now = Date.now(); const first = programmes.find((p) => p.stop > now && now - p.start < api.archiveDepth * 1000); if (first) api.seekTo(first.start) }, disabled: !api.archiveAvailable },
    { id: 'goLive', label: t('goLive'), run: api.goLive, disabled: !api.archiveOn },
    { id: 'mute', label: api.muted ? t('sound') : t('mute'), run: () => api.setMute(!api.muted) },
    { id: 'fav', label: t('favorites'), run: () => toggleFavorite(channel.id), active: isFav },
    { id: 'channels', label: t('channels'), run: onOpenChannels },
    { id: 'programme', label: t('schedule'), run: onOpenProgramme },
    { id: 'menu', label: t('menu'), run: onOpenMenu },
  ]

  useEffect(() => { setBtn(0) }, [])

  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.children[Math.min(btn, actions.length - 1)]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [btn]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleKey = (key: string): boolean => {
    if (key === 'ArrowLeft') { setBtn((b) => cycleIndex(actions.length, b, -1)); return true }
    if (key === 'ArrowRight') { setBtn((b) => cycleIndex(actions.length, b, 1)); return true }
    if (key === 'Enter' || key === ' ') { actions[Math.min(btn, actions.length - 1)].run(); return true }
    return false
  }
  apiRef.current = { handleKey }

  // размонтирование снимает handle, чтобы клавиши не шли в скрытую панель
  useEffect(() => () => { apiRef.current = null }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-[5%] pb-[2.2%] pt-[3%]"
    >
      {/* шкала передачи в точке воспроизведения */}
      {api.archiveAvailable && api.prog && (
        <div className="mb-[0.6em]">
          <div className="mb-[0.2em] flex items-baseline justify-between gap-[1em] text-[0.95em] tabular-nums text-white/75">
            <span>{fmtTime(api.prog.start)}</span>
            <span className="min-w-0 flex-1 truncate text-center text-white">{api.prog.title}</span>
            <span>{fmtTime(api.prog.stop)}</span>
          </div>
          <div className="h-[0.35em] rounded bg-white/20">
            <div
              className="h-full rounded bg-live"
              style={{ width: `${Math.min(100, (api.progPos / Math.max(1, api.progLen)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* статус: прямой эфир или отставание */}
      <div className="mb-[0.5em] flex items-baseline gap-[1em] text-[1.05em] text-white">
        {api.archiveOn ? (
          <>
            <span className="rounded bg-white/15 px-[0.5em] py-[0.05em] font-bold uppercase tracking-wide">{t('archive')}</span>
            <span className="font-mono tabular-nums">−{fmtHms(api.lagSec)}</span>
            <button onClick={api.goLive} className="rounded bg-white/20 px-[0.7em] py-[0.1em] font-semibold hover:bg-white/30">
              {t('goLive')}
            </button>
          </>
        ) : (
          <span className="rounded bg-live px-[0.5em] py-[0.05em] font-bold uppercase tracking-wide text-white">{t('live')}</span>
        )}
      </div>

      {/* кнопки */}
      <div ref={listRef} className="flex items-center gap-[0.5em] overflow-x-auto pb-[0.2em]">
        {actions.map((action, i) => (
          <button
            key={action.id}
            disabled={action.disabled}
            onClick={action.run}
            className={`shrink-0 whitespace-nowrap rounded-[0.45em] px-[1em] py-[0.5em] text-[1.15em] font-semibold transition ${
              i === btn
                ? 'bg-white text-black ring-4 ring-white/90'
                : action.active
                  ? 'bg-white/25 text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
            } disabled:opacity-35`}
          >
            {action.icon ?? action.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Отставание в формате −0:12:34. */
export function fmtHms(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
