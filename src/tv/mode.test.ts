import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeviceSignals } from './mode'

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
})
