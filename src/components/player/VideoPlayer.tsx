import { useEffect, useRef, useState, useCallback } from 'react'
import type Hls from 'hls.js'

interface Props {
  src: string
  title: string
  subtitle?: string
  /** канал всегда в прямом эфире: без промотки/прогресса */
  forceLive?: boolean
}

const MUTE_KEY = 'zala-web.muted'

/** Пользователь выключил звук в прошлый раз? */
function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function saveMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch { /* приватный режим */ }
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(ss).padStart(2, '0')}`
}

export function VideoPlayer({ src, title, subtitle, forceLive = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const hideTimer = useRef<number | undefined>(undefined)

  const [playing, setPlaying] = useState(false)
  // звук: стартуем с тем состоянием, которое пользователь оставил в прошлый раз;
  // если браузер заблокирует автоплей со звуком — покажем кнопку «Включить звук»
  const [muted, setMuted] = useState(loadMuted)
  const mutedRef = useRef(muted)
  useEffect(() => { mutedRef.current = muted }, [muted])
  /** Единая точка смены звука: сразу снимает плашку «Включить звук»,
   *  а выбор пользователя (persist=true) запоминает между запусками. */
  const applyMute = useCallback((value: boolean, persist = true) => {
    mutedRef.current = value
    setMuted(value)
    if (!value) setNeedUnmute(false)
    if (persist) saveMuted(value)
  }, [])
  const [needUnmute, setNeedUnmute] = useState(false)

  // Браузер блокирует автоплей со звуком до первого действия на странице.
  // Любой первый тап/клавиша — уже жест, включаем звук и убираем плашку.
  useEffect(() => {
    if (!needUnmute) return
    const onGesture = () => applyMute(false)
    window.addEventListener('pointerdown', onGesture, { once: true })
    window.addEventListener('keydown', onGesture, { once: true })
    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
    }
  }, [needUnmute, applyMute])
  const [volume, setVolume] = useState(0.8)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [live, setLive] = useState(forceLive)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  // --- HLS attach ---
  // hls.js подгружается отдельным чанком: интерфейс и программа канала
  // появляются не дожидаясь библиотеки воспроизведения (~120 КБ gzip)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    setStatus('loading')
    let hls: Hls | null = null
    let cancelled = false

    const attachNative = () => {
      video.src = src
      video.muted = mutedRef.current
      setStatus('ready')
      void video.play().catch(() => setPlaying(false))
    }

    void import('hls.js')
      .then(({ default: HlsLib }) => {
        if (cancelled) return
        if (HlsLib.isSupported()) {
          hls = new HlsLib({ lowLatencyMode: false })
          hlsRef.current = hls
          hls.loadSource(src)
          hls.attachMedia(video)
          hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
            setStatus('ready')
            // звук был выключен в прошлый раз — не навязываем его снова
            if (mutedRef.current) {
              video.muted = true
              void video.play().catch(() => setPlaying(false))
              return
            }
            // пытаемся стартовать со звуком; при блокировке — muted + кнопка
            video.muted = false
            video.play().catch(() => {
              // это не выбор пользователя, поэтому не сохраняем в настройках
              video.muted = true
              setMuted(true)
              setNeedUnmute(true)
              void video.play().catch(() => setPlaying(false))
            })
          })
          hls.on(HlsLib.Events.ERROR, (_e, data) => {
            if (data.fatal) setStatus('error')
          })
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          attachNative()
        } else {
          setStatus('error')
        }
      })
      .catch(() => {
        if (cancelled) return
        if (video.canPlayType('application/vnd.apple.mpegurl')) attachNative()
        else setStatus('error')
      })

    return () => {
      cancelled = true
      hls?.destroy()
      hlsRef.current = null
    }
  }, [src])

  // --- sync UI with video events ---
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onTime = () => setTime(v.currentTime)
    const onMeta = () => {
      setDuration(Number.isFinite(v.duration) ? v.duration : 0)
      setLive(forceLive || !Number.isFinite(v.duration) || v.duration === 0)
    }
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('durationchange', onMeta)
    return () => {
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('timeupdate', onTime)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('durationchange', onMeta)
    }
  }, [])

  useEffect(() => {
    const v = videoRef.current
    if (v) {
      v.muted = muted
      v.volume = volume
    }
  }, [muted, volume])

  const showControls = useCallback(() => {
    setControlsVisible(true)
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), 3000)
  }, [])

  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      // жест пользователя — можно включить звук, если он был заблокирован
      if (needUnmute) applyMute(false)
      void v.play()
    }
    else v.pause()
  }, [needUnmute, applyMute])

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen()
  }, [])

  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration)) return
    v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration)
  }, [])

  // --- hotkeys ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      switch (e.code) {
        case 'Space': e.preventDefault(); togglePlay(); break
        case 'ArrowLeft': seekBy(-10); break
        case 'ArrowRight': seekBy(10); break
        case 'KeyM': applyMute(!mutedRef.current); break
        case 'KeyF': toggleFullscreen(); break
      }
      showControls()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seekBy, toggleFullscreen, showControls, applyMute])

  return (
    <div
      ref={containerRef}
      className="group relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-[inset_0_0_0_1px_theme(colors.surface-3)]"
      style={{ background: 'radial-gradient(130% 100% at 50% -10%, rgba(35,43,53,.9) 0%, transparent 55%), #0c0f13' }}
      onMouseMove={showControls}
      onMouseLeave={() => setControlsVisible(playing ? false : true)}
      onClick={togglePlay}
    >
      <video
        ref={videoRef}
        className="h-full w-full object-contain"
        playsInline
        autoPlay
      />

      {/* Браузер заблокировал автоплей со звуком — предлагаем включить */}
      {needUnmute && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            const v = videoRef.current
            if (v) void v.play()
            applyMute(false)
          }}
          className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/85"
        >
          🔇 Включить звук
        </button>
      )}

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-surface-3 border-t-ink-2" />
        </div>
      )}
      {status === 'error' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/70 px-6 text-center">
          <div>
            <p className="text-lg font-semibold text-white">Поток недоступен</p>
            <p className="mt-1 text-sm text-white/70">Демо-поток не отвечает. Попробуйте другой канал.</p>
          </div>
        </div>
      )}
      {!playing && status === 'ready' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-white/10 backdrop-blur transition group-hover:bg-white/20">
            <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-ink-1"><path d="M8 5v14l11-7z" /></svg>
          </div>
        </div>
      )}

      {/* Заголовок канала */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent p-4 transition-opacity ${
          controlsVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {live && (
            <span className="rounded-md bg-live px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white shadow-[0_2px_10px_rgba(229,96,79,0.35)]">
              Live
            </span>
          )}
          <div>
            <p className="text-sm font-semibold text-white">{title}</p>
            {subtitle && <p className="text-xs text-white/75">{subtitle}</p>}
          </div>
        </div>
      </div>

      {/* Контролы */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-4 pb-3 pt-8 transition-opacity ${
          controlsVisible ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {!live && (
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={1}
            value={time}
            onChange={(e) => {
              const v = videoRef.current
              if (v) v.currentTime = Number(e.target.value)
            }}
            className="mb-2 w-full accent-white"
          />
        )}
        <div className="flex items-center gap-3 text-white">
          <button onClick={togglePlay} className="rounded-lg p-1.5 hover:bg-white/10" aria-label={playing ? 'Пауза' : 'Играть'}>
            {playing
              ? <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
              : <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M8 5v14l11-7z" /></svg>}
          </button>
          <button onClick={() => applyMute(!muted)} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Звук">
            {muted
              ? <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M16.5 12 20 8.5 18.5 7 15 10.5 11.5 7 10 8.5 13.5 12 10 15.5 11.5 17 15 13.5 18.5 17 20 15.5zM4 9v6h4l5 4V5L8 9z" /></svg>
              : <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M3 9v6h4l5 4V5L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z" /></svg>}
          </button>
          <input
            type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
            onChange={(e) => { const v = Number(e.target.value); setVolume(v); applyMute(v === 0, false) }}
            className="w-24 accent-white"
            aria-label="Громкость"
          />
          <span className="ml-auto text-xs tabular-nums text-white/70">
            {live ? 'Прямой эфир' : `${fmt(time)} / ${fmt(duration)}`}
          </span>
          <button onClick={toggleFullscreen} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Полный экран">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M7 14H5v5h5v-2H7zM5 10h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z" /></svg>
          </button>
        </div>
      </div>
    </div>
  )
}
