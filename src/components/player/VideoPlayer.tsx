import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type Hls from 'hls.js'
import type { Programme } from '../../api'
import { castChannel, loadCast, type CastContext } from '../../cast'
import { fmtTime as fmtClock, useT } from '../../i18n'
import { VIDEO_POSTER } from './poster'
import {
  createRecoveryTracker,
  describeHlsError,
  nextRetryDelay,
  STREAM_RETRY_DELAYS_MS,
} from './streamRetry'

/** Состояние плеера и управление им — для внешних панелей (телевизионный интерфейс). */
export interface PlayerApi {
  playing: boolean
  muted: boolean
  /** громкость 0…1 */
  volume: number
  /** браузер заблокировал звук — нужно предложить включить */
  needUnmute: boolean
  status: 'loading' | 'ready' | 'error'
  /** последняя фатальная ошибка потока (для телеметрии/логов; в тестовых заглушках может отсутствовать) */
  streamError?: string | null
  streamErrorAt?: number | null
  streamRecoveredAt?: number | null
  streamRetries?: number
  /** это поток без перемотки (демо), а не живой эфир */
  live: boolean
  /** отставание от края эфира, с; 0 — прямой эфир */
  lagSec: number
  archiveOn: boolean
  archiveAvailable: boolean
  archiveDepth: number
  /** передача в точке воспроизведения и позиция внутри неё */
  prog?: Programme
  progPos: number
  progLen: number
  togglePlay(): void
  setMute(muted: boolean): void
  /** установить громкость 0…1 (0 выключает звук, >0 включает) */
  setVolume(volume: number): void
  /** включить звук, если браузер не дал стартовать со звуком */
  unmute(): void
  /** шаг по архиву, с (положительный — к эфиру) */
  stepArchive(deltaSec: number): void
  seekTo(ts: number): void
  goLive(): void
  toggleFullscreen(): void
}

interface Props {
  src: string
  title: string
  subtitle?: string
  /** канал всегда в прямом эфире: вместо промотки — архив (timeshift) */
  forceLive?: boolean
  /** программа канала на сегодня: по ней строится перемотка по архиву */
  programmes?: Programme[]
  /** глубина архива канала в секундах */
  archiveSeconds?: number
  /** начать с этого момента (мс): «смотреть с начала» или клик по прошлой передаче */
  startAt?: number | null
  /** игрок вернулся к прямому эфиру */
  onLive?: () => void
  /** телевизионный режим: без мышиных контролов и хоткеев, видео занимает весь контейнер */
  tv?: boolean
  /** свои панели поверх видео: получают состояние плеера и управление им */
  children?: (api: PlayerApi) => ReactNode
}

/** Глубина архива по умолчанию: у ZALA окно 48 часов. */
const DEFAULT_ARCHIVE_SECONDS = 48 * 3600
/** До этой величины отставания поток остаётся «прямым» (как в официальном плеере). */
const MIN_LAG_SECONDS = 5

/** Минимальный набор полей Remote Playback API (есть не во всех браузерах). */
interface RemotePlaybackLike extends EventTarget {
  state: 'disconnected' | 'connecting' | 'connected'
  prompt(): Promise<void>
}

type VideoWithRemote = HTMLVideoElement & {
  remote?: RemotePlaybackLike
  webkitShowPlaybackTargetPicker?: () => void
  webkitCurrentPlaybackTargetIsWireless?: boolean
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

/** Поток архива: тот же HLS-адрес + offset=-<секунды> (минус — назад от края эфира). */
function archiveUrl(src: string, lagSec: number): string {
  if (lagSec <= MIN_LAG_SECONDS) return src
  return `${src}${src.includes('?') ? '&' : '?'}offset=-${Math.round(lagSec)}`
}

export function VideoPlayer({
  src,
  title,
  subtitle,
  forceLive = false,
  programmes,
  archiveSeconds,
  startAt,
  onLive,
  tv = false,
  children,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const t = useT()

  const archiveDepth = archiveSeconds ?? DEFAULT_ARCHIVE_SECONDS
  // пока глубина не измерена — считаем, что архив есть; 0 = архива нет вовсе
  const archiveAvailable = forceLive && (archiveSeconds === undefined || archiveSeconds >= MIN_LAG_SECONDS)
  // отставание от края эфира в секундах (0 = прямой эфир); пока смотрим архив,
  // оно не меняется: и эфир, и точка воспроизведения идут с одинаковой скоростью
  const [lagSec, setLagSec] = useState(0)
  const lagRef = useRef(0)
  useEffect(() => { lagRef.current = lagSec }, [lagSec])
  // позиция в программе зависит от текущего времени — тикаем раз в секунду
  const [clock, setClock] = useState(Date.now())

  // тик нужен, только когда показываем шкалу программы
  useEffect(() => {
    if (!forceLive || !programmes?.length) return
    const t = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [forceLive, programmes])

  // смена канала = возврат к прямому эфиру
  const baseSrcRef = useRef(src)
  useEffect(() => {
    if (baseSrcRef.current === src) return
    baseSrcRef.current = src
    setLagSec(0)
  }, [src])

  const onLiveRef = useRef(onLive)
  useEffect(() => { onLiveRef.current = onLive }, [onLive])

  // замер пришёл позже, и архив оказался короче текущего отставания — выходим в эфир
  useEffect(() => {
    if (lagRef.current > archiveDepth) { setLagSec(0); onLiveRef.current?.() }
  }, [archiveDepth])

  // «смотреть с начала»: применяем один раз и сразу очищаем запрос
  useEffect(() => {
    if (!startAt) return
    const lag = Math.round((Date.now() - startAt) / 1000)
    setLagSec(lag > MIN_LAG_SECONDS && lag <= archiveDepth ? lag : 0)
    onLiveRef.current?.()
  }, [startAt, archiveDepth])

  /** Фактический адрес потока: прямой эфир или точка архива. */
  const playSrc = archiveUrl(src, lagSec)
  const playSrcRef = useRef(playSrc)
  playSrcRef.current = playSrc

  const [playing, setPlaying] = useState(false)
  // звук: на компьютере стартуем с сохранённого состояния, на ТВ всегда со звуком
  // (там отдельный mute телевизора и пульт, сохранённый mute только путает)
  const [muted, setMuted] = useState(() => (tv ? false : loadMuted()))
  const mutedRef = useRef(muted)
  useEffect(() => { mutedRef.current = muted }, [muted])
  /** Единая точка смены звука: сразу снимает плашку «Включить звук»,
   *  а выбор пользователя (persist=true) запоминает между запусками. */
  const applyMute = useCallback((value: boolean, persist = true) => {
    mutedRef.current = value
    setMuted(value)
    if (!value) setNeedUnmute(false)
    if (persist && !tv) saveMuted(value)
  }, [tv])
  const [needUnmute, setNeedUnmute] = useState(false)

  // Браузер блокирует автоплей со звуком до первого действия на странице.
  // Любой первый тап/клавиша — уже жест, включаем звук и убираем плашку.
  useEffect(() => {
    if (!needUnmute) return
    const onGesture = () => {
      const v = videoRef.current
      if (v) {
        v.muted = false
        pausedByUserRef.current = false
        void v.play().catch(() => { /* поток уже играет или загрузится */ })
      }
      applyMute(false)
    }
    window.addEventListener('pointerdown', onGesture, { once: true })
    window.addEventListener('keydown', onGesture, { once: true })
    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
    }
  }, [needUnmute, applyMute])
  const [volume, setVolumeState] = useState(0.8)
  /** Единая точка смены громкости: 0 выключает звук, >0 включает. */
  const applyVolume = useCallback((value: number, persist = true) => {
    const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
    setVolumeState(clamped)
    if (clamped > 0 && mutedRef.current) applyMute(false, persist)
    else if (clamped === 0 && !mutedRef.current) applyMute(true, persist)
  }, [applyMute])
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [live, setLive] = useState(forceLive)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // диагностика потока: последняя ошибка, время и число автоповторов
  const [streamError, setStreamError] = useState<string | null>(null)
  const [streamErrorAt, setStreamErrorAt] = useState<number | null>(null)
  const [streamRecoveredAt, setStreamRecoveredAt] = useState<number | null>(null)
  const [streamRetries, setStreamRetries] = useState(0)
  const errorRetryRef = useRef<{ src: string; attempts: number; timer?: number }>({ src: '', attempts: 0 })
  // поставил ли пользователь поток на паузу: автоповтор после сбоя её не снимает.
  // Технические паузы (например, при старте Cast) этот флаг не трогают
  const pausedByUserRef = useRef(false)
  /** Восстановление подтверждено реальным воспроизведением — диагностика сбоя очищается. */
  const confirmRecovery = useCallback(() => {
    const retry = errorRetryRef.current
    if (retry.src !== playSrcRef.current || retry.attempts === 0) return
    retry.attempts = 0
    setStreamRecoveredAt(Date.now())
    setStreamRetries(0)
    setStreamError(null)
    setStreamErrorAt(null)
    console.info('[ZALA] stream recovered after retry')
  }, [])
  const recovery = useMemo(() => createRecoveryTracker(confirmRecovery), [confirmRecovery])
  // трансляция на ТВ: Google Cast (Chromecast), иначе AirPlay/Remote Playback
  const [castCtx, setCastCtx] = useState<CastContext | null>(null)
  const [canCast, setCanCast] = useState(false)
  const [casting, setCasting] = useState(false)
  // перезапуск HLS-потока, если видео декодируется, а звуковая дорожка молчит
  const [reloadToken, setReloadToken] = useState(0)
  const retriedAudioRef = useRef<Set<string>>(new Set())
  /** какой адрес уже отдан приёмнику — чтобы не перезагружать тот же канал */
  const castedUrlRef = useRef<string | null>(null)

  // --- доступность трансляции на ТВ ---
  // Cast SDK (gstatic) грузим только по нажатию кнопки, чтобы не тянуть
  // полмегабайта чужих скриптов на каждый запуск плеера
  useEffect(() => {
    const v = videoRef.current as VideoWithRemote | null
    if (!v) return
    const airplay = typeof v.webkitShowPlaybackTargetPicker === 'function'
    const remotePlayback = Boolean(v.remote?.prompt)
    setCanCast(airplay || remotePlayback)
  }, [])

  // статус сессии Cast: пока идёт трансляция, локально не играем
  useEffect(() => {
    if (!castCtx) return
    const onSessionChange = () => {
      const active = Boolean(castCtx.getCurrentSession())
      setCasting(active)
      if (active) videoRef.current?.pause()
    }
    castCtx.addEventListener('SESSION_STATE_CHANGED', onSessionChange)
    onSessionChange()
    return () => castCtx.removeEventListener('SESSION_STATE_CHANGED', onSessionChange)
  }, [castCtx])

  // переключили канал во время трансляции — отправляем приёмнику новый поток
  useEffect(() => {
    if (!castCtx || !casting) return
    if (castedUrlRef.current === playSrc) return
    const session = castCtx.getCurrentSession()
    if (!session) return
    castedUrlRef.current = playSrc
    void session.loadMedia({
      media: { contentId: playSrc, contentType: 'application/x-mpegURL', streamType: 'LIVE', metadata: { type: 0, title } },
      autoplay: true,
    }).catch(() => { /* приёмник не принял поток — остаёмся на текущем */ })
  }, [playSrc, title, casting, castCtx])

  // --- HLS attach ---
  // hls.js подгружается отдельным чанком: интерфейс и программа канала
  // появляются не дожидаясь библиотеки воспроизведения (~120 КБ gzip)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    setStatus('loading')
    if (errorRetryRef.current.src !== playSrc) {
      if (errorRetryRef.current.timer !== undefined) {
        window.clearTimeout(errorRetryRef.current.timer)
      }
      errorRetryRef.current = { src: playSrc, attempts: 0 }
      // другой поток: сбои и пауза предыдущего к нему не относятся
      pausedByUserRef.current = false
      setStreamError(null)
      setStreamErrorAt(null)
      setStreamRecoveredAt(null)
      setStreamRetries(0)
    }
    let hls: Hls | null = null
    let cancelled = false

    /** play() с правильной обработкой блокировки звука и гонок при смене потока. */
    const playSafely = (video: HTMLVideoElement, onBlocked: () => void) => {
      video.muted = false
      void video.play().catch((err: unknown) => {
        if (cancelled) return
        const name = (err as { name?: string } | null)?.name
        // Только политика автоплея реально блокирует звук; AbortError — это
        // прерванный предыдущий load, а не повод выключать звук навсегда.
        if (name === 'NotAllowedError') {
          onBlocked()
          return
        }
        if (name !== 'AbortError') setPlaying(false)
      })
    }

    const onAutoplayBlocked = () => {
      video.muted = true
      applyMute(true, false)
      setNeedUnmute(true)
      void video.play().catch(() => { if (!cancelled) setPlaying(false) })
    }

    const attachNative = () => {
      video.src = playSrc
      if (mutedRef.current) {
        video.muted = true
        setStatus('ready')
        void video.play().catch(() => { if (!cancelled) setPlaying(false) })
      } else {
        setStatus('ready')
        playSafely(video, onAutoplayBlocked)
      }
    }

    void import('hls.js')
      .then(({ default: HlsLib }) => {
        if (cancelled) return
        if (HlsLib.isSupported()) {
          hls = new HlsLib({ lowLatencyMode: false })
          hlsRef.current = hls
          hls.loadSource(playSrc)
          hls.attachMedia(video)
          const ensureAudioTrack = () => {
            if (!hls) return
            const tracks = (hls as Hls & { audioTracks?: unknown[] }).audioTracks
            // если в потоке есть отдельные аудиодорожки, но ни одна не выбрана —
            // включаем первую, иначе видео играет без звука
            if (Array.isArray(tracks) && tracks.length > 0 && hls.audioTrack < 0) hls.audioTrack = 0
          }
          hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
            ensureAudioTrack()
            setStatus('ready')
            // пользователь стоял на паузе до сбоя: поток перезагружен и готов,
            // но автоповтор не снимает паузу — дождёмся play() от пользователя
            if (pausedByUserRef.current) return
            // звук был выключен в прошлый раз — не навязываем его снова
            if (mutedRef.current) {
              video.muted = true
              void video.play().catch(() => { if (!cancelled) setPlaying(false) })
              return
            }
            // пытаемся стартовать со звуком; при блокировке — muted + подсказка
            playSafely(video, onAutoplayBlocked)
          })
          const audioUpdated = HlsLib.Events?.AUDIO_TRACKS_UPDATED
          if (audioUpdated) hls.on(audioUpdated, ensureAudioTrack)
          hls.on(HlsLib.Events.ERROR, (_e, data) => {
            if (!data.fatal) return
            // точка архива недоступна (глубина меньше, запись стёрта) — возвращаемся в эфир
            if (lagRef.current > 0) { setLagSec(0); onLiveRef.current?.(); return }
            // сбой сети/CDN/потока: перезапускаем HLS с нарастающей паузой,
            // экран ошибки показываем только после исчерпания попыток
            const retry = errorRetryRef.current
            if (retry.src !== playSrc) {
              if (retry.timer !== undefined) window.clearTimeout(retry.timer)
              retry.src = playSrc
              retry.attempts = 0
            }
            const attempt = retry.attempts + 1
            const delay = nextRetryDelay(attempt)
            const summary = describeHlsError(data, playSrc)
            setStreamError(summary)
            setStreamErrorAt(Date.now())
            setStreamRetries(attempt)
            retry.attempts = attempt
            // поток остановлен и до конца повтора (или до экрана ошибки) не играет
            setPlaying(false)
            video.pause()
            if (delay !== null) {
              setStatus('loading')
              // восстановление подтверждается только реальным воспроизведением
              // после этого сбоя, а не событием play при перезапуске
              recovery.reset()
              console.warn(
                `[ZALA] stream error, retry ${attempt}/${STREAM_RETRY_DELAYS_MS.length} in ${delay}ms: ${summary}`,
              )
              retry.timer = window.setTimeout(() => {
                retry.timer = undefined
                if (!cancelled) setReloadToken((n) => n + 1)
              }, delay)
              return
            }
            console.error(`[ZALA] stream error, retries exhausted: ${summary}`)
            setStatus('error')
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
      if (errorRetryRef.current.timer !== undefined) {
        window.clearTimeout(errorRetryRef.current.timer)
        errorRetryRef.current.timer = undefined
      }
      // отсчёт «10 с подряд» относится к этому экземпляру потока — начинаем заново
      recovery.interrupt()
      hls?.destroy()
      hlsRef.current = null
    }
  }, [playSrc, reloadToken, applyMute, recovery])

  // новая попытка авто-восстановления звука для нового канала/потока
  useEffect(() => {
    retriedAudioRef.current.delete(playSrc)
  }, [playSrc])

  // --- sync UI with video events ---
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    /** Ждём ли подтверждения восстановления: после сбоя этот поток ещё не играл. */
    const awaitingRecovery = () => {
      const retry = errorRetryRef.current
      return retry.src === playSrcRef.current && retry.attempts > 0
    }
    const onPlay = () => {
      setPlaying(true)
      // play лишь начинает отсчёт: счётчик попыток он не сбрасывает
      if (awaitingRecovery()) recovery.playing()
    }
    const onPlaying = () => {
      if (awaitingRecovery()) recovery.playing()
    }
    const onPause = () => {
      setPlaying(false)
      recovery.interrupt()
    }
    // данные кончились — воспроизведение не «идёт подряд», отсчёт начнётся заново
    const onWaiting = () => recovery.interrupt()
    const onTime = () => {
      setTime(v.currentTime)
      if (awaitingRecovery()) recovery.progress(v.currentTime)
    }
    const onMeta = () => {
      setDuration(Number.isFinite(v.duration) ? v.duration : 0)
      setLive(forceLive || !Number.isFinite(v.duration) || v.duration === 0)
    }
    v.addEventListener('play', onPlay)
    v.addEventListener('playing', onPlaying)
    v.addEventListener('pause', onPause)
    v.addEventListener('waiting', onWaiting)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('durationchange', onMeta)
    return () => {
      v.removeEventListener('play', onPlay)
      v.removeEventListener('playing', onPlaying)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('waiting', onWaiting)
      v.removeEventListener('timeupdate', onTime)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('durationchange', onMeta)
    }
  }, [recovery])

  useEffect(() => {
    const v = videoRef.current
    if (v) {
      v.muted = muted
      v.volume = volume
    }
  }, [muted, volume])

  // Авто-восстановление звука: в Chromium/WebView есть счётчики декодированных
  // байт. Если видео декодируется, звук включён, но аудиобайты не растут —
  // перезапускаем HLS один раз (частый случай — сбой/зависание аудиодорожки).
  useEffect(() => {
    if (!playing || muted || volume === 0 || status !== 'ready') return
    const v = videoRef.current as (HTMLVideoElement & {
      webkitAudioDecodedByteCount?: number
      webkitVideoDecodedByteCount?: number
    }) | null
    if (!v || typeof v.webkitAudioDecodedByteCount !== 'number' || typeof v.webkitVideoDecodedByteCount !== 'number') return

    const baseAudio = v.webkitAudioDecodedByteCount
    const baseVideo = v.webkitVideoDecodedByteCount
    let ticks = 0
    const timer = window.setInterval(() => {
      if (v.paused) return
      ticks += 1
      if (ticks < 4) return
      window.clearInterval(timer)
      const audioBytes = v.webkitAudioDecodedByteCount ?? 0
      const videoBytes = v.webkitVideoDecodedByteCount ?? 0
      if (videoBytes > baseVideo && audioBytes === baseAudio && !retriedAudioRef.current.has(playSrc)) {
        retriedAudioRef.current.add(playSrc)
        setReloadToken((n) => n + 1)
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [playing, muted, volume, status, playSrc, reloadToken])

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
      pausedByUserRef.current = false
      if (needUnmute) applyMute(false)
      void v.play()
    }
    else {
      // пауза по желанию пользователя: автоповтор потока не будет её снимать
      pausedByUserRef.current = true
      v.pause()
    }
  }, [needUnmute, applyMute])

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen()
  }, [])

  /** Отдать поток телевизору: Google Cast, иначе Remote Playback / AirPlay. */
  const castToDevice = useCallback(async () => {
    // 1) Google Cast: приёмник сам скачает HLS по ссылке (как в YouTube)
    const ctx = castCtx ?? (await loadCast())
    if (ctx) {
      if (!castCtx) setCastCtx(ctx)
      try {
        await castChannel(ctx, playSrc, title)
        castedUrlRef.current = playSrc
        setCasting(true)
        videoRef.current?.pause()
        return
      } catch {
        // устройство не выбрали или приёмник отказался — пробуем AirPlay
      }
    }

    // 2) AirPlay и Remote Playback: элементу нужен прямой URL, а не MSE-поток hls.js
    const v = videoRef.current as VideoWithRemote | null
    if (!v) return

    const nativeHls = v.canPlayType('application/vnd.apple.mpegurl') !== ''
    if (nativeHls && v.currentSrc !== playSrc) {
      hlsRef.current?.destroy()
      hlsRef.current = null
      v.src = playSrc
      v.muted = mutedRef.current
      void v.play().catch(() => setPlaying(false))
    }

    if (v.remote?.prompt) {
      try {
        await v.remote.prompt()
      } catch {
        // пикер закрыли или подходящих устройств нет
      }
      return
    }
    v.webkitShowPlaybackTargetPicker?.()
  }, [castCtx, playSrc, title])

  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration)) return
    v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration)
  }, [])

  // --- архив (timeshift): позиция считается от текущего времени минус отставание ---
  const posTs = clock - lagSec * 1000
  const archiveOn = forceLive && lagSec > 0
  const prog = forceLive ? programmes?.find((p) => posTs >= p.start && posTs < p.stop) : undefined
  const progPos = prog ? (posTs - prog.start) / 1000 : 0
  const progLen = prog ? (prog.stop - prog.start) / 1000 : 0
  // перетаскивание ползунка: применяем только когда его отпустили,
  // иначе на каждом движении перезагружался бы поток
  const [scrub, setScrub] = useState<number | null>(null)
  const scrubRef = useRef<number | null>(null)

  const seekTo = useCallback((targetTs: number) => {
    const lag = Math.round((Date.now() - targetTs) / 1000)
    const clamped = Math.min(archiveDepth, Math.max(0, lag))
    setLagSec(clamped > MIN_LAG_SECONDS ? clamped : 0)
    if (clamped <= MIN_LAG_SECONDS) onLiveRef.current?.()
  }, [archiveDepth])

  const stepArchive = useCallback((deltaSec: number) => {
    seekTo(Date.now() - lagRef.current * 1000 + deltaSec * 1000)
  }, [seekTo])

  const commitScrub = useCallback(() => {
    const value = scrubRef.current
    scrubRef.current = null
    setScrub(null)
    if (value !== null && prog) seekTo(prog.start + value * 1000)
  }, [prog, seekTo])

  // --- hotkeys ---
  useEffect(() => {
    // в телевизионном режиме кнопки стрелок принадлежат навигации по интерфейсу
    if (tv) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      switch (e.code) {
        case 'Space': e.preventDefault(); togglePlay(); break
        // в эфире стрелки перематывают архив, в записи (мок) — сам файл
        case 'ArrowLeft': archiveAvailable ? stepArchive(-60) : seekBy(-10); break
        case 'ArrowRight': archiveAvailable ? stepArchive(60) : seekBy(10); break
        case 'KeyM': applyMute(!mutedRef.current); break
        case 'KeyF': toggleFullscreen(); break
      }
      showControls()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seekBy, stepArchive, archiveAvailable, toggleFullscreen, showControls, applyMute, tv])

  const api: PlayerApi = {
    playing,
    muted,
    volume,
    needUnmute,
    status,
    streamError,
    streamErrorAt,
    streamRecoveredAt,
    streamRetries,
    live,
    lagSec,
    archiveOn,
    archiveAvailable,
    archiveDepth,
    prog,
    progPos,
    progLen,
    togglePlay,
    setMute: applyMute,
    setVolume: applyVolume,
    unmute: () => {
      pausedByUserRef.current = false
      void videoRef.current?.play()
      applyMute(false)
    },
    stepArchive,
    seekTo,
    goLive: () => seekTo(Date.now()),
    toggleFullscreen,
  }

  return (
    <div
      ref={containerRef}
      className={`group relative w-full overflow-hidden bg-black ${
        tv ? 'h-full' : 'aspect-video rounded-2xl shadow-[inset_0_0_0_1px_theme(colors.surface-3)]'
      }`}
      style={{ background: 'radial-gradient(130% 100% at 50% -10%, rgba(35,43,53,.9) 0%, transparent 55%), #0c0f13' }}
      onMouseMove={showControls}
      onMouseLeave={() => setControlsVisible(playing ? false : true)}
      onClick={togglePlay}
    >
      <video
        ref={videoRef}
        className="h-full w-full object-contain"
        poster={VIDEO_POSTER}
        playsInline
        autoPlay
        // AirPlay доступен только если элемент это разрешает
        {...{ 'x-webkit-airplay': 'allow' }}
      />

      {/* Браузер заблокировал автоплей со звуком — предлагаем включить.
          В ТВ-режиме подсказка видна, а звук включит любая кнопка пульта. */}
      {needUnmute && (
        tv ? (
          <div className="pointer-events-none absolute left-1/2 top-[12%] z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm">
            🔇 {t('soundBlockedTv')}
          </div>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation()
              const v = videoRef.current
              pausedByUserRef.current = false
              if (v) void v.play()
              applyMute(false)
            }}
            className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/85"
          >
            🔇 {t('enableSound')}
          </button>
        )
      )}

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-surface-3 border-t-ink-2" />
        </div>
      )}
      {status === 'error' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/70 px-6 text-center">
          <div>
            <p className="text-lg font-semibold text-white">{t('streamUnavailable')}</p>
            <p className="mt-1 text-sm text-white/70">{t('streamUnavailableHint')}</p>
          </div>
        </div>
      )}
      {!tv && !playing && status === 'ready' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-white/10 backdrop-blur transition group-hover:bg-white/20">
            <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-ink-1"><path d="M8 5v14l11-7z" /></svg>
          </div>
        </div>
      )}

      {/* мышиные контролы: в телевизионном режиме их заменяет внешняя панель (children) */}
      {!tv && (
        <>
          {/* Заголовок канала */}
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent p-4 transition-opacity ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {/* цвет — только у прямого эфира; в архиве бейдж нейтральный */}
              {live && !archiveOn && (
                <span className="rounded-md bg-live px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white shadow-[0_2px_10px_rgba(229,96,79,0.35)]">
                  Live
                </span>
              )}
              {archiveOn && (
                <span className="whitespace-nowrap rounded-md bg-white/15 px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white backdrop-blur">
                  {t('archive')} · −{fmt(lagSec)}
                </span>
              )}
              {casting && (
                <span className="rounded-md bg-white/15 px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white backdrop-blur">
                  {t('onTv')}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{title}</p>
                {/* в архиве показываем передачу в точке воспроизведения, а не «сейчас» */}
                {archiveOn && prog ? (
                  <p className="line-clamp-2 text-xs text-white/75">{fmtClock(prog.start)}–{fmtClock(prog.stop)} · {prog.title}</p>
                ) : (
                  subtitle && <p className="line-clamp-2 text-xs text-white/75">{subtitle}</p>
                )}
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

            {/* Архив: шкала текущей передачи в точке воспроизведения */}
            {archiveAvailable && prog && (
              <div className="mb-1.5">
                <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[11px] tabular-nums text-white/70">
                  <span>{fmtClock(prog.start)}</span>
                  <span className="min-w-0 flex-1 truncate text-center text-white/85">{prog.title}</span>
                  <span>{fmtClock(prog.stop)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, progLen)}
                  step={1}
                  value={scrub ?? Math.min(progPos, progLen)}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    scrubRef.current = v
                    setScrub(v)
                  }}
                  onPointerUp={commitScrub}
                  onKeyUp={commitScrub}
                  onBlur={commitScrub}
                  className="w-full accent-white"
                  aria-label={t('positionInProgramme')}
                />
              </div>
            )}

            {archiveAvailable && (
              <div className="mb-1 flex items-center gap-1 text-white">
                <button
                  onClick={() => prog && seekTo(prog.start)}
                  disabled={!prog}
                  className="rounded-lg p-1.5 transition hover:bg-white/10 disabled:opacity-40"
                  aria-label={t('fromProgrammeStart')}
                  title={t('fromProgrammeStart')}
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg>
                </button>
                <button
                  onClick={() => stepArchive(-60)}
                  className="rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition hover:bg-white/10"
                  aria-label={t('back60')}
                >
                  −60
                </button>
                <button
                  onClick={() => stepArchive(60)}
                  className="rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition hover:bg-white/10"
                  aria-label={t('forward60')}
                >
                  +60
                </button>
                <span className="ml-auto text-xs tabular-nums text-white/70">
                  {archiveOn ? `${t('archive')} · −${fmt(lagSec)}` : t('live')}
                </span>
                {archiveOn && (
                  <button
                    onClick={() => seekTo(Date.now())}
                    className="ml-2 rounded-md bg-white/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition hover:bg-white/25"
                    aria-label={t('backToLive')}
                  >
                    {t('goLive')}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-3 text-white">
              <button onClick={togglePlay} className="rounded-lg p-1.5 hover:bg-white/10" aria-label={playing ? t('pause') : t('play')}>
                {playing
                  ? <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
                  : <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M8 5v14l11-7z" /></svg>}
              </button>
              <button onClick={() => applyMute(!muted)} className="rounded-lg p-1.5 hover:bg-white/10" aria-label={t('sound')}>
                {muted
                  ? <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M16.5 12 20 8.5 18.5 7 15 10.5 11.5 7 10 8.5 13.5 12 10 15.5 11.5 17 15 13.5 18.5 17 20 15.5zM4 9v6h4l5 4V5L8 9z" /></svg>
                  : <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M3 9v6h4l5 4V5L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z" /></svg>}
              </button>
              <input
                type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
                onChange={(e) => applyVolume(Number(e.target.value), false)}
                className="w-24 accent-white"
                aria-label={t('volume')}
              />
              {/* на узких экранах подпись не нужна — место занимают кнопки;
                  у эфирных каналов состояние пишется в строке архива выше */}
              {forceLive ? (
                <span className="ml-auto" />
              ) : (
                <span className="ml-auto hidden text-xs tabular-nums text-white/70 sm:inline">
                  {live ? t('live') : `${fmt(time)} / ${fmt(duration)}`}
                </span>
              )}
              {canCast && (
                <button
                  onClick={castToDevice}
                  className={`rounded-lg p-1.5 transition hover:bg-white/10 ${casting ? 'bg-white/15 text-white' : ''}`}
                  aria-label={casting ? t('castingInProgress') : t('castToTv')}
                  title={casting ? t('castingToTv') : t('castToTv')}
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                    <path d="M3 18v3h3a3 3 0 0 0-3-3zm0-4v2a5 5 0 0 1 5 5h2a7 7 0 0 0-7-7zm0-4v2a9 9 0 0 1 9 9h2A11 11 0 0 0 3 10zm18-6H3a2 2 0 0 0-2 2v2h2V6h18v12h-8v2h8a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
                  </svg>
                </button>
              )}
              <button onClick={toggleFullscreen} className="rounded-lg p-1.5 hover:bg-white/10" aria-label={t('fullscreen')}>
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M7 14H5v5h5v-2H7zM5 10h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z" /></svg>
              </button>
            </div>
          </div>
        </>
      )}

      {children?.(api)}
    </div>
  )
}
