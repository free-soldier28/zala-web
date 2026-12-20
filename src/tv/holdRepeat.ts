/**
 * Автоповтор ↑↓ для переключения каналов с немедленной остановкой при
 * отпускании кнопки.
 *
 * Нативный автоповтор Android WebView присылает поток keydown с repeat=true;
 * если JS не успевает (переключение канала с загрузкой потока), очередь
 * повторов продолжает щёлкать уже после отпускания. Поэтому шаги делает наш
 * таймер, а repeat-события — только «сердцебиение» («кнопка ещё зажата»).
 * Настоящий keyup (новый APK/браузер) останавливает сразу. Старый APK не
 * присылает keyup при отпускании — для него таймер замечает пропажу
 * сердцебиения и останавливается сам.
 */

export type HoldDir = -1 | 1

export interface HoldRepeatOptions {
  /** пауза после первого шага до начала автоповтора */
  initialDelayMs?: number
  /** интервал между следующими шагами */
  intervalMs?: number
  /** сколько ждать сердцебиение repeat-событий, прежде чем считать кнопку отпущенной */
  heartbeatTimeoutMs?: number
  /** синтетический keyup старого Android-враппера приходит сразу за keydown */
  syntheticKeyUpMs?: number
}

export interface HoldRepeater {
  /** keydown ↑↓: repeat=true — только обновляет «сердцебиение» */
  onKeyDown(dir: HoldDir, repeat: boolean): void
  /** keyup ↑↓; release=true — настоящий отпуск (новый APK/браузер) */
  onKeyUp(dir: HoldDir, release?: boolean): void
  stop(): void
  isHolding(): boolean
}

export function createHoldRepeater(
  onStep: (dir: HoldDir) => void,
  options: HoldRepeatOptions = {},
): HoldRepeater {
  const initialDelayMs = options.initialDelayMs ?? 350
  const intervalMs = options.intervalMs ?? 220
  const heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 150
  const syntheticKeyUpMs = options.syntheticKeyUpMs ?? 60

  let dir: HoldDir | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastHeartbeat = 0
  let lastKeyDownAt = 0
  let sawRepeat = false

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    dir = null
    sawRepeat = false
  }

  const schedule = (delay: number) => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(tick, delay)
  }

  const tick = () => {
    timer = null
    if (dir === null) return
    // heartbeat проверяем только после первого repeat-события: до его начала
    // (задержка повтора у пульта) кнопка считается зажатой
    if (sawRepeat && Date.now() - lastHeartbeat > heartbeatTimeoutMs) {
      clear()
      return
    }
    onStep(dir)
    schedule(intervalMs)
  }

  const start = (d: HoldDir) => {
    clear()
    dir = d
    lastHeartbeat = Date.now()
    onStep(d)
    schedule(initialDelayMs)
  }

  return {
    onKeyDown(d, repeat) {
      lastKeyDownAt = Date.now()
      if (!repeat) {
        start(d)
        return
      }
      // Повтор того же направления — только подтверждение удержания;
      // шаг сделает таймер, а не очередь нативных событий.
      if (dir !== d) {
        start(d)
        return
      }
      sawRepeat = true
      lastHeartbeat = Date.now()
    },

    onKeyUp(d, release = false) {
      if (dir === null) return
      // Старый враппер шлёт keyup синхронно за каждым keydown (включая
      // повторы) — это не отпускание кнопки.
      if (!release && Date.now() - lastKeyDownAt <= syntheticKeyUpMs) return
      if (dir === d) clear()
    },

    stop: clear,
    isHolding: () => dir !== null,
  }
}
