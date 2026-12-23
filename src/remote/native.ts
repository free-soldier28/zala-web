/**
 * JS-мост к нативной Android TV обёртке (android/.../MainActivity.java).
 * В APK страница получает window.ZalaNative: локальный сервер на ТВ сам
 * принимает команды аддона и хранит состояние, а страница только отдаёт
 * ему состояние/каталог и исполняет пришедшие команды.
 */

export interface ZalaNativeBridge {
  setPairingCode(code: string): void
  clearPairingCode(): void
  isPaired(): boolean
  reportState(json: string): void
  reportCatalog(json: string): void
  getDeviceName?: () => string
  getVersionInfo?: () => string
  checkUpdate?: () => void
  installUpdate?: (url: string) => void
  exitApp?: () => void
}

export interface NativeUpdaterBridge extends ZalaNativeBridge {
  getVersionInfo(): string
  checkUpdate(): void
  installUpdate(url: string): void
}

/** Мост обновления APK (есть только в новой версии Android TV обёртки). */
export function getNativeUpdater(): NativeUpdaterBridge | null {
  const bridge = getNativeBridge()
  if (!bridge) return null
  if (
    typeof bridge.getVersionInfo !== 'function' ||
    typeof bridge.checkUpdate !== 'function' ||
    typeof bridge.installUpdate !== 'function'
  ) {
    return null
  }
  return bridge as NativeUpdaterBridge
}

/** Страница открыта в Android TV обёртке (JS-мост ZalaNative присутствует). */
export function isNativeHost(): boolean {
  if (typeof window === 'undefined') return false
  const b = (window as unknown as { ZalaNative?: unknown }).ZalaNative
  return Boolean(b && typeof b === 'object')
}

/** Доступно ли полное закрытие приложения (только в Android TV обёртке). */
export function canExitNativeApp(): boolean {
  return getNativeExit() !== null
}

/** Полностью закрыть приложение через нативный мост; false — моста нет. */
export function exitNativeApp(): boolean {
  const exit = getNativeExit()
  if (!exit) return false
  exit()
  return true
}

function getNativeExit(): (() => void) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { ZalaNative?: { exitApp?: unknown } }
  const bridge = w.ZalaNative
  if (!bridge || typeof bridge.exitApp !== 'function') return null
  const fn = bridge.exitApp as () => void
  return () => fn.call(bridge)
}

export function getNativeBridge(): ZalaNativeBridge | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { ZalaNative?: Partial<ZalaNativeBridge> }
  const b = w.ZalaNative
  if (
    !b ||
    typeof b.setPairingCode !== 'function' ||
    typeof b.clearPairingCode !== 'function' ||
    typeof b.reportState !== 'function' ||
    typeof b.reportCatalog !== 'function'
  ) {
    return null
  }
  return b as ZalaNativeBridge
}

function randomFraction(): number {
  try {
    const arr = new Uint32Array(1)
    globalThis.crypto?.getRandomValues?.(arr)
    if (typeof arr[0] === 'number') return arr[0] / 0x1_0000_0000
  } catch { /* crypto недоступен */ }
  return Math.random()
}

/** Шестизначный временный код сопряжения (100000…999999). */
export function generatePairingCode(rand: () => number = randomFraction): string {
  const r = Math.min(0.999999999, Math.max(0, rand()))
  return String(100000 + Math.floor(r * 900000))
}

/** Регистрация обработчика команд от нативного сервера; возвращает функцию снятия. */
export function bindNativeCommandHandler(handler: (cmd: unknown) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const w = window as unknown as { __zalaRemoteCommand?: (cmd: unknown) => void }
  w.__zalaRemoteCommand = handler
  return () => {
    if (w.__zalaRemoteCommand === handler) delete w.__zalaRemoteCommand
  }
}
