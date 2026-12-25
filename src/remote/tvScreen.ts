/**
 * Экран плеера для удалённого управления.
 *
 * useRemoteControl живёт на уровне App и не размонтируется, пока открыт
 * телевизионный интерфейс (когда он был внутри TvPlayer, на странице программы
 * команды терялись). TvPlayer регистрирует здесь свои обработчики и API плеера:
 * команды выполняются теми же функциями, что и кнопки пульта, без дублирования.
 * На остальных страницах (программа, диагностика) плеера на экране нет —
 * команды ему запоминаются до возвращения к просмотру.
 */
import { useEffect, useRef } from 'react'
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import type { RemoteCommand } from './commands'

export interface TvRemoteScreen {
  /** включить канал (как выбор в панели) */
  selectChannel(channel: Channel): void
  /** шаг по списку каналов: 1 — следующий, -1 — предыдущий */
  stepChannel(delta: 1 | -1): void
  /** API плеера или null, пока плеер не отрисован */
  getApi(): PlayerApi | null
  /** «назад» на экране просмотра — та же обработка, что и кнопка пульта */
  back(): void
}

/** Сколько команд плееру копится, пока его нет на экране. */
const DEFERRED_LIMIT = 20

let screen: TvRemoteScreen | null = null
/** Выполняет отложенные команды, когда плеер снова доступен. */
let flusher: ((commands: RemoteCommand[]) => void) | null = null
const deferred: RemoteCommand[] = []

/** Зарегистрированный экран плеера; null — плеер сейчас не показан. */
export function remoteScreen(): TvRemoteScreen | null {
  return screen
}

/** Выполнить отложенные команды, если плеер доступен. */
export function flushDeferredRemoteCommands(): void {
  if (!deferred.length || !screen?.getApi() || !flusher) return
  flusher(deferred.splice(0))
}

/** Регистрация экрана плеера; возвращает функцию снятия регистрации. */
export function attachRemoteScreen(next: TvRemoteScreen): () => void {
  screen = next
  flushDeferredRemoteCommands()
  return () => {
    if (screen === next) screen = null
  }
}

/** Запомнить команду плеера до его появления на экране. */
export function deferRemoteCommand(cmd: RemoteCommand): boolean {
  if (deferred.length >= DEFERRED_LIMIT) deferred.shift()
  deferred.push(cmd)
  return true
}

/** Кто выполняет отложенные команды (компонент подключения на уровне App). */
export function setRemoteCommandFlusher(fn: ((commands: RemoteCommand[]) => void) | null): void {
  flusher = fn
  flushDeferredRemoteCommands()
}

/**
 * Регистрирует экран плеера на время жизни компонента. Обработчики читаются
 * через ref, так что регистрация не пересоздаётся при каждом рендере.
 */
export function useRemoteScreen(handlers: TvRemoteScreen): void {
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(
    () => attachRemoteScreen({
      selectChannel: (channel) => ref.current.selectChannel(channel),
      stepChannel: (delta) => ref.current.stepChannel(delta),
      getApi: () => ref.current.getApi(),
      back: () => ref.current.back(),
    }),
    [],
  )
}
