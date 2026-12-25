/** Политика перезапуска HLS при фатальных ошибках и краткое описание причины. */

export const STREAM_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 8000] as const

/** Задержка перед повтором (1-based номер попытки); null — попытки кончились. */
export function nextRetryDelay(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > STREAM_RETRY_DELAYS_MS.length) return null
  return STREAM_RETRY_DELAYS_MS[attempt - 1]
}

/**
 * Подтверждение восстановления после сбоя. Само событие play — не доказательство:
 * оно срабатывает при каждом перезапуске потока, в том числе перед новой ошибкой.
 * Поток считается восстановившимся, когда позиция воспроизведения ушла вперёд
 * настолько (секунды)…
 */
export const RECOVERY_PROGRESS_SEC = 5
/** …либо когда он играл столько подряд (мс) без пауз, остановок и новой фатальной ошибки. */
export const RECOVERY_PLAYING_MS = 10_000

export interface RecoveryTracker {
  /** Воспроизведение запущено или возобновилось (play/playing): стартует отсчёт «10 с подряд». */
  playing(): void
  /** Позиция воспроизведения изменилась (timeupdate). */
  progress(currentTime: number): void
  /** Воспроизведение остановилось (пауза, ожидание данных, перезагрузка потока). */
  interrupt(): void
  /** Новый сбой: восстановление текущего потока ждём заново. */
  reset(): void
}

/**
 * Отслеживает реальное воспроизведение после сбоя и вызывает onRecovered один раз,
 * когда восстановление подтверждено. До первого reset ничего не делает.
 */
export function createRecoveryTracker(onRecovered: () => void): RecoveryTracker {
  let armed = false
  let baseTime: number | null = null
  let timer: number | undefined

  const clearTimer = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timer = undefined
    }
  }
  const recover = () => {
    clearTimer()
    armed = false
    onRecovered()
  }
  const startStreakTimer = () => {
    if (timer !== undefined) return
    timer = window.setTimeout(() => {
      timer = undefined
      recover()
    }, RECOVERY_PLAYING_MS)
  }

  return {
    playing() {
      if (armed) startStreakTimer()
    },
    progress(currentTime) {
      if (!armed) return
      // точка отсчёта берётся один раз: остановки не обнуляют уже пройденное
      if (baseTime === null) baseTime = currentTime
      startStreakTimer()
      if (currentTime - baseTime >= RECOVERY_PROGRESS_SEC) recover()
    },
    interrupt: clearTimer,
    reset() {
      clearTimer()
      baseTime = null
      armed = true
    },
  }
}

export interface HlsErrorLike {
  type?: string
  details?: string
  reason?: string
  response?: { code?: number; text?: string }
  error?: { message?: string }
}

function srcHost(src: string): string {
  try {
    return new URL(src).host
  } catch {
    return ''
  }
}

/** Строка для логов/телеметрии: хост + тип/детали ошибки hls.js + HTTP-код. */
export function describeHlsError(data: HlsErrorLike | null | undefined, src: string): string {
  const parts: string[] = []
  const host = srcHost(src)
  if (host) parts.push(host)
  if (data?.type) parts.push(String(data.type))
  if (data?.details) parts.push(String(data.details))
  if (data?.reason) parts.push(String(data.reason))
  else if (data?.error?.message) parts.push(String(data.error.message))
  const code = data?.response?.code
  if (code) parts.push(`HTTP ${code}`)
  return parts.join(' ').slice(0, 200) || 'unknown stream error'
}
