// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeviceSignals } from './mode'
import { readDeviceSignals, useTvEnabled, useTvMode } from './mode'

const pc: DeviceSignals = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  hover: true,
  touch: false,
  width: 1920,
  height: 1080,
}

describe('looksLikeTv — распознавание телевизора', () => {
  it('компьютер и телефон — не телевизор', async () => {
    const { looksLikeTv } = await import('./mode')
    expect(looksLikeTv(pc)).toBe(false)
    expect(looksLikeTv({ ...pc, hover: false, touch: true, width: 390, height: 844 })).toBe(false)
    // небольшое окно без мыши и сенсора (киоск, встроенный экран) — тоже не телевизор
    expect(looksLikeTv({ ...pc, hover: false, width: 800, height: 600 })).toBe(false)
  })

  it('большой экран без сенсора и без наведения курсора', async () => {
    const { looksLikeTv } = await import('./mode')
    expect(looksLikeTv({ ...pc, hover: false })).toBe(true)
  })

  it('подпись браузера, в которой написано «телевизор»', async () => {
    const { looksLikeTv } = await import('./mode')
    const withUa = (userAgent: string) => looksLikeTv({ ...pc, userAgent })
    expect(withUa('Mozilla/5.0 (Linux; Android 9; BRAVIA 4K 2019 Build/PTT1.190322.001) Chrome/74')).toBe(true)
    expect(withUa('Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/79')).toBe(true)
    expect(withUa('Mozilla/5.0 (Linux; Tizen 5.5; SmartHub; SMART-TV) Chrome/76')).toBe(true)
    expect(withUa('Mozilla/5.0 (Linux; Android 9; AFTT Build/PS7662.3684N) Chrome/108')).toBe(true)
  })

  it('случайные слова в подписи телевизором не считаются', async () => {
    const { looksLikeTv } = await import('./mode')
    // «after» содержит «aft», но это не код приставки Fire TV
    expect(looksLikeTv({ ...pc, userAgent: 'Mozilla/5.0 (Linux; Android 13; after Build/TQ3A) Chrome/120' })).toBe(false)
  })
})

describe('useTvMode — выбор интерфейса', () => {
  beforeEach(() => localStorage.clear())

  it('по умолчанию «авто»; ручной выбор запоминается', async () => {
    vi.resetModules()
    const first = await import('./mode')
    expect(first.useTvMode.getState().mode).toBe('auto')

    first.useTvMode.getState().setMode('tv')
    expect(localStorage.getItem('zala-web.tv')).toBe('tv')

    vi.resetModules()
    const second = await import('./mode')
    expect(second.useTvMode.getState().mode).toBe('tv')
  })

  it('испорченная запись в хранилище не мешает', async () => {
    localStorage.setItem('zala-web.tv', 'klingon')
    vi.resetModules()
    const { useTvMode } = await import('./mode')

    expect(useTvMode.getState().mode).toBe('auto')
  })

  it('недоступное хранилище при загрузке даёт режим «авто»', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    try {
      vi.resetModules()
      const fresh = await import('./mode')
      expect(fresh.useTvMode.getState().mode).toBe('auto')
    } finally {
      spy.mockRestore()
    }
  })
})

function setDevice(opts: { hover: boolean; touch: number; width: number; height: number }): void {
  window.matchMedia = ((query: string) => ({
    matches: query === '(hover: hover)' ? opts.hover : false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false },
  })) as unknown as typeof window.matchMedia
  Object.defineProperty(navigator, 'maxTouchPoints', { value: opts.touch, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: opts.width, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: opts.height, configurable: true })
}

describe('readDeviceSignals — сигналы устройства из браузера', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('читает hover, touch, размеры и User-Agent', () => {
    setDevice({ hover: true, touch: 3, width: 1440, height: 900 })
    const s = readDeviceSignals()
    expect(s.hover).toBe(true)
    expect(s.touch).toBe(true)
    expect(s.width).toBe(1440)
    expect(s.height).toBe(900)
    expect(s.userAgent).toBe(navigator.userAgent)
  })

  it('отсутствие hover и сенсора даёт false', () => {
    setDevice({ hover: false, touch: 0, width: 1920, height: 1080 })
    const s = readDeviceSignals()
    expect(s.hover).toBe(false)
    expect(s.touch).toBe(false)
  })

  it('если matchMedia недоступен, hover считается false', () => {
    const original = window.matchMedia
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true, writable: true })
    try {
      expect(readDeviceSignals().hover).toBe(false)
    } finally {
      window.matchMedia = original
    }
  })
})

describe('useTvEnabled — включён ли телевизионный интерфейс', () => {
  beforeEach(() => {
    localStorage.clear()
    useTvMode.setState({ mode: 'auto' })
    document.documentElement.classList.remove('tv')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('в режиме auto следует за распознаванием устройства и реагирует на resize', () => {
    setDevice({ hover: true, touch: 0, width: 1920, height: 1080 })
    const { result } = renderHook(() => useTvEnabled())
    expect(result.current).toBe(false)
    expect(document.documentElement.classList.contains('tv')).toBe(false)

    act(() => {
      setDevice({ hover: false, touch: 0, width: 1920, height: 1080 })
      window.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toBe(true)
    expect(document.documentElement.classList.contains('tv')).toBe(true)

    act(() => {
      setDevice({ hover: false, touch: 1, width: 1920, height: 1080 })
      window.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toBe(false)
    expect(document.documentElement.classList.contains('tv')).toBe(false)
  })

  it('ручной режим tv/desktop не зависит от устройства', () => {
    setDevice({ hover: true, touch: 0, width: 400, height: 300 })
    const { result, unmount } = renderHook(() => useTvEnabled())
    expect(result.current).toBe(false)

    act(() => { useTvMode.setState({ mode: 'tv' }) })
    expect(result.current).toBe(true)
    expect(document.documentElement.classList.contains('tv')).toBe(true)

    act(() => { useTvMode.setState({ mode: 'desktop' }) })
    expect(result.current).toBe(false)

    // в ручном режиме resize не включает ТВ-интерфейс
    act(() => {
      setDevice({ hover: false, touch: 0, width: 1920, height: 1080 })
      window.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toBe(false)
    unmount()
  })

  it('setMode сохраняет выбор и переживает недоступное хранилище', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(() => useTvMode.getState().setMode('tv')).not.toThrow()
    expect(useTvMode.getState().mode).toBe('tv')
    expect(spy).toHaveBeenCalledWith('zala-web.tv', 'tv')
  })
})

describe('isTvDevice — блокировка обычного интерфейса на телевизоре', () => {
  const nativeWindow = window as unknown as { ZalaNative?: unknown }

  beforeEach(() => {
    localStorage.clear()
    delete nativeWindow.ZalaNative
  })

  afterEach(() => {
    delete nativeWindow.ZalaNative
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('нативная обёртка включает ТВ-режим и игнорирует сохранённый desktop', async () => {
    localStorage.setItem('zala-web.tv', 'desktop')
    Object.defineProperty(window, 'ZalaNative', { value: {}, configurable: true, writable: true })
    vi.resetModules()
    const { isTvDevice, useTvMode } = await import('./mode')

    expect(isTvDevice()).toBe(true)
    expect(useTvMode.getState().mode).toBe('tv')

    useTvMode.getState().setMode('desktop')
    expect(useTvMode.getState().mode).toBe('tv')
    expect(localStorage.getItem('zala-web.tv')).toBe('tv')
  })

  it('ТВ-браузер по User-Agent тоже не получает desktop', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'userAgent')
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 11; AndroidTV) Chrome/120',
      configurable: true,
    })
    try {
      localStorage.setItem('zala-web.tv', 'desktop')
      vi.resetModules()
      const { isTvDevice, useTvMode } = await import('./mode')
      expect(isTvDevice()).toBe(true)
      expect(useTvMode.getState().mode).toBe('tv')
    } finally {
      if (original) Object.defineProperty(navigator, 'userAgent', original)
      else delete (navigator as unknown as { userAgent?: string }).userAgent
    }
  })

  it('useTvEnabled остаётся включённым на нативной обёртке даже при режиме desktop', async () => {
    Object.defineProperty(window, 'ZalaNative', { value: {}, configurable: true, writable: true })
    vi.resetModules()
    const { useTvEnabled, useTvMode } = await import('./mode')
    useTvMode.setState({ mode: 'desktop' })

    const { result } = renderHook(() => useTvEnabled())
    expect(result.current).toBe(true)
    expect(document.documentElement.classList.contains('tv')).toBe(true)
  })
})
