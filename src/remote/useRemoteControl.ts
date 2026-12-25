import { useCallback, useEffect, useMemo, useRef } from 'react'
import { loadControlConfig } from './config'
import { executeRemoteCommand, type RemoteCommand, type RemoteTarget } from './commands'
import { bindNativeCommandHandler, getNativeBridge } from './native'
import {
  apiUrl,
  authHeaders,
  catalogPayload,
  eventsUrl,
  nextReconnectDelay,
  statePayload,
  CATALOG_PATH,
  STATE_PATH,
} from './transport'

/** Императивная часть подключения: дослать состояние серверу (например, после отложенной команды). */
export interface RemoteControlHandle {
  report(): void
}

/** EventSource.CLOSED по спецификации: соединение закрыто окончательно, браузер сам не переподключится. */
const EVENT_SOURCE_CLOSED = 2

/**
 * Подключение ТВ-плеера к управлению:
 * - в Android TV APK — через JS-мост window.ZalaNative и локальный сервер
 *   на телевизоре (сопряжение по коду из меню);
 * - в обычном браузере — исходящее SSE-подключение к аддону по адресу и
 *   токену из localStorage / ссылки ?control=&token=.
 */
export function useRemoteControl(target: RemoteTarget): RemoteControlHandle {
  const targetRef = useRef(target)
  targetRef.current = target

  // настройки/нативный мост читаем один раз при монтировании
  const configRef = useRef<ReturnType<typeof loadControlConfig> | null | undefined>(undefined)
  if (configRef.current === undefined) configRef.current = loadControlConfig()
  const nativeRef = useRef<ReturnType<typeof getNativeBridge> | null | undefined>(undefined)
  if (nativeRef.current === undefined) nativeRef.current = getNativeBridge()

  // отчёт о состоянии при смене канала (чтобы аддон/Алиса видели актуальный канал сразу)
  const reportRef = useRef<() => void>(() => {})
  // каталог каналов: хук монтируется раньше, чем каналы приходят из сети,
  // поэтому при изменении списка его нужно отдать заново
  const catalogRef = useRef<() => void>(() => {})
  const onlineRef = useRef(false)
  const currentId = target.current?.id
  useEffect(() => {
    if (!currentId || !onlineRef.current) return
    reportRef.current()
  }, [currentId])
  const catalogKey = target.channels.map((c) => `${c.id}:${c.number}:${c.name}`).join('|')
  useEffect(() => {
    if (!catalogKey || !onlineRef.current) return
    catalogRef.current()
  }, [catalogKey])

  // ── Android TV APK: локальный сервер на ТВ, команды приходят через JS-мост ──
  useEffect(() => {
    const native = nativeRef.current
    if (!native) return
    let closed = false

    const payload = () => {
      const t = targetRef.current
      return statePayload(t.current, t.getApi(), {
        language: t.getLanguage(),
        favorite: t.current ? t.isFavorite(t.current.id) : false,
      })
    }
    const reportState = () => {
      if (closed) return
      native.reportState(JSON.stringify(payload()))
    }
    const reportCatalog = () => {
      if (closed) return
      native.reportCatalog(JSON.stringify(catalogPayload(targetRef.current.channels)))
    }
    const onCommand = (raw: unknown) => {
      const cmd = raw as RemoteCommand
      if (!cmd || typeof cmd !== 'object') return
      executeRemoteCommand(cmd, targetRef.current)
      reportState()
      // состояние плеера (playing/volume) обновится после ре-рендера
      window.setTimeout(reportState, 150)
    }

    reportRef.current = reportState
    catalogRef.current = reportCatalog
    onlineRef.current = true
    const unbind = bindNativeCommandHandler(onCommand)
    reportCatalog()
    reportState()
    const timer = window.setInterval(reportState, 10_000)

    return () => {
      closed = true
      onlineRef.current = false
      reportRef.current = () => {}
      catalogRef.current = () => {}
      unbind()
      window.clearInterval(timer)
    }
  }, [])

  // ── браузер: исходящее SSE-подключение к серверу управления ──
  useEffect(() => {
    const config = configRef.current
    if (nativeRef.current || !config || typeof EventSource === 'undefined') return
    let closed = false
    let source: EventSource | null = null
    let stateTimer: number | undefined
    let reconnectTimer: number | undefined
    let failures = 0

    const post = (path: string, body: unknown) => {
      if (closed) return
      void fetch(apiUrl(config.url, path), {
        method: 'POST',
        headers: authHeaders(config.token),
        body: JSON.stringify(body),
      }).catch(() => { /* сервер недоступен — EventSource переподключится сам */ })
    }

    const reportState = () => {
      const t = targetRef.current
      post(STATE_PATH, statePayload(t.current, t.getApi(), {
        language: t.getLanguage(),
        favorite: t.current ? t.isFavorite(t.current.id) : false,
      }))
    }
    const reportCatalog = () => {
      const t = targetRef.current
      post(CATALOG_PATH, catalogPayload(t.channels))
    }
    reportRef.current = reportState
    catalogRef.current = reportCatalog

    const onHello = () => {
      onlineRef.current = true
      reportCatalog()
      reportState()
    }
    const onCommand = (event: Event) => {
      let cmd: RemoteCommand
      try {
        cmd = JSON.parse((event as MessageEvent).data) as RemoteCommand
      } catch {
        return
      }
      executeRemoteCommand(cmd, targetRef.current)
      reportState()
      window.setTimeout(reportState, 150)
    }

    const dropSource = () => {
      if (!source) return
      source.removeEventListener('hello', onHello)
      source.removeEventListener('command', onCommand)
      source.close()
      source = null
    }

    /** Открыть соединение; false — EventSource не удалось создать. */
    const connect = (): boolean => {
      if (closed) return false
      try {
        source = new EventSource(eventsUrl(config))
      } catch {
        return false
      }
      source.addEventListener('hello', onHello)
      source.addEventListener('command', onCommand)
      source.onopen = () => {
        failures = 0
        // на случай, если hello не дошёл — сообщим состояние и каталог
        onlineRef.current = true
        reportCatalog()
        reportState()
      }
      source.onerror = () => {
        onlineRef.current = false
        // После HTTP-ошибки (не 200 — перезапуск или обновление аддона, протухший
        // адрес) браузер закрывает соединение навсегда и сам не переподключается:
        // восстанавливаем сами с нарастающей паузой. Обрыв сети браузер
        // исправляет сам (readyState CONNECTING) — в это время не мешаем
        if (source?.readyState === EVENT_SOURCE_CLOSED) reconnect()
      }
      return true
    }

    const reconnect = () => {
      const delay = nextReconnectDelay(failures)
      failures += 1
      dropSource()
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      reconnectTimer = window.setTimeout(connect, delay)
    }

    if (!connect()) return

    stateTimer = window.setInterval(reportState, 10_000)

    return () => {
      closed = true
      onlineRef.current = false
      reportRef.current = () => {}
      catalogRef.current = () => {}
      if (stateTimer !== undefined) window.clearInterval(stateTimer)
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      dropSource()
    }
  }, [])

  const report = useCallback(() => reportRef.current(), [])
  return useMemo(() => ({ report }), [report])
}
