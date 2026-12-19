import { useEffect, useState } from 'react'
import { create } from 'zustand'

/**
 * Какой интерфейс показывать: обычный (мышь, сенсор) или телевизионный
 * (управление с пульта). По умолчанию телевизор распознаётся автоматически,
 * ручной выбор запоминается.
 */
export type TvMode = 'auto' | 'tv' | 'desktop'

const LS_KEY = 'zala-web.tv'

function load(): TvMode {
  try {
    const saved = localStorage.getItem(LS_KEY)
    return saved === 'tv' || saved === 'desktop' ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

export const useTvMode = create<{ mode: TvMode; setMode(mode: TvMode): void }>((set) => ({
  mode: load(),
  setMode: (mode) => {
    try { localStorage.setItem(LS_KEY, mode) } catch { /* приватный режим */ }
    set({ mode })
  },
}))

/** Что о устройстве говорит браузер — снаружи, чтобы проверять распознавание тестами. */
export interface DeviceSignals {
  userAgent: string
  /** есть ли наведение курсора (мышь) */
  hover: boolean
  /** есть ли сенсор */
  touch: boolean
  width: number
  height: number
}

/** Браузеры и прошивки, которые пишут «телевизор» прямо в подписи. */
const TV_UA =
  /smart-?tv|android ?tv|bravia|netcast|web0s|tizen|hbbtv|crkey|fire ?tv|aft[a-z]\b|shield|mi ?box|tv bro|puffin|vidaa|viera|roku/i

/** Похоже ли устройство на телевизор. */
export function looksLikeTv(s: DeviceSignals): boolean {
  if (TV_UA.test(s.userAgent)) return true
  // большой экран без сенсора и без наведения курсора — это телевизор:
  // телефон и планшет имеют сенсор, у компьютера есть мышь
  return !s.hover && !s.touch && s.width >= 900 && s.height >= 480
}

export function readDeviceSignals(): DeviceSignals {
  const mq = (query: string) =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  return {
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    hover: mq('(hover: hover)'),
    touch: typeof navigator === 'undefined' ? false : (navigator.maxTouchPoints ?? 0) > 0,
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  }
}

/** Включён ли телевизионный интерфейс: вручную или по распознаванию устройства. */
export function useTvEnabled(): boolean {
  const mode = useTvMode((s) => s.mode)
  const [device, setDevice] = useState(() => looksLikeTv(readDeviceSignals()))

  // в режиме «авто» следим за размером окна: его подписываем на класс <html>,
  // от него масштабируется весь телевизионный интерфейс
  useEffect(() => {
    if (mode !== 'auto') return
    const check = () => setDevice(looksLikeTv(readDeviceSignals()))
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [mode])

  const enabled = mode === 'tv' || (mode === 'auto' && device)

  useEffect(() => {
    document.documentElement.classList.toggle('tv', enabled)
  }, [enabled])

  return enabled
}
