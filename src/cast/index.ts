/**
 * Трансляция на телевизор.
 *
 * Основной путь — Google Cast SDK (так же, как в YouTube): телефон/десктоп
 * отправляет приёмнику ссылку на HLS, телевизор играет поток сам.
 * Регистрация своего receiver-приложения не нужна — используем
 * Default Media Receiver (CC1AD845), он умеет HLS.
 *
 * Если Cast недоступен (Safari/iOS), остаётся AirPlay или Remote Playback API.
 */

/** Default Media Receiver: стандартный приёмник, поддерживает HLS. */
export const CAST_RECEIVER_ID = 'CC1AD845'

const CAST_SDK_URL = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'

export interface CastMediaInfo {
  contentId: string
  contentType: string
  streamType: 'LIVE' | 'BUFFERED'
  metadata?: { type: number; title?: string; subtitle?: string }
}

export interface CastSession {
  loadMedia(request: {
    media: CastMediaInfo
    autoplay?: boolean
    currentTime?: number
  }): Promise<unknown>
  endSession?(stopCasting: boolean): void
}

export interface CastContext {
  setOptions(options: { receiverApplicationId: string; autoJoinPolicy?: string }): void
  requestSession(): Promise<unknown>
  getCurrentSession(): CastSession | null
  getCastState(): string
  addEventListener(type: 'SESSION_STATE_CHANGED' | 'CAST_STATE_CHANGED', handler: () => void): void
  removeEventListener(type: 'SESSION_STATE_CHANGED' | 'CAST_STATE_CHANGED', handler: () => void): void
}

interface CastFramework {
  CastContext: { getInstance(): CastContext }
  SessionState: { SESSION_STARTED: string; SESSION_RESUMED: string; SESSION_ENDED: string }
}

type CastWindow = Window & {
  cast?: { framework?: CastFramework }
  __onGCastApiAvailable?: (available: boolean) => void
}

let pending: Promise<CastContext | null> | null = null
/** Тег скрипта прошлой попытки: перед новой снимаем, чтобы не копить нерабочие. */
let script: HTMLScriptElement | null = null

/** Загружает Cast SDK по требованию. null — Cast в этом браузере недоступен. */
export function loadCast(): Promise<CastContext | null> {
  if (pending) return pending

  const attempt = new Promise<CastContext | null>((resolve) => {
    const w = window as CastWindow
    let settled = false
    const done = (ctx: CastContext | null) => {
      if (settled) return
      settled = true
      resolve(ctx)
    }

    const init = () => {
      try {
        const framework = w.cast?.framework
        if (!framework) return done(null)
        const ctx = framework.CastContext.getInstance()
        ctx.setOptions({ receiverApplicationId: CAST_RECEIVER_ID, autoJoinPolicy: 'origin_scoped' })
        done(ctx)
      } catch {
        done(null)
      }
    }

    if (w.cast?.framework) {
      init()
      return
    }

    // SDK сам вызовет этот хук, когда загрузится
    w.__onGCastApiAvailable = (available: boolean) => {
      if (available) init()
      else done(null)
    }

    script?.remove()
    script = document.createElement('script')
    script.src = CAST_SDK_URL
    script.async = true
    script.onerror = () => done(null)
    document.head.appendChild(script)

    // без Cast-устройств/поддержки не держим кнопку в подвешенном состоянии
    window.setTimeout(() => done(null), 8000)
  })

  // Неудача не запоминается: иначе одна ошибка загрузки (сеть, блокировка gstatic)
  // отключала Cast до перезагрузки страницы. Следующее нажатие пробует снова
  pending = attempt.then((ctx) => {
    if (ctx === null) pending = null
    return ctx
  })

  return pending
}

/** Запускает трансляцию канала и возвращает сессию. */
export async function castChannel(ctx: CastContext, url: string, title?: string): Promise<CastSession> {
  await ctx.requestSession().catch(() => { /* пользователь мог отменить */ })
  const session = ctx.getCurrentSession()
  if (!session) throw new Error('Сессия трансляции не создана')

  await session.loadMedia({
    media: {
      contentId: url,
      contentType: 'application/x-mpegURL',
      streamType: 'LIVE',
      metadata: title ? { type: 0, title } : undefined,
    },
    autoplay: true,
  })
  return session
}
