// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeActiveElement, readProbeInfo } from './probe'

function valueOf(rows: Array<{ label: string; value: string }>, label: string): string {
  const row = rows.find((r) => r.label === label)
  if (!row) throw new Error(`Нет строки «${label}»`)
  return row.value
}

function setMediaSource(ms: { isTypeSupported(type: string): boolean } | undefined): void {
  if (ms === undefined) {
    delete (globalThis as { MediaSource?: unknown }).MediaSource
  } else {
    Object.defineProperty(globalThis, 'MediaSource', { value: ms, configurable: true, writable: true })
  }
}

function setMatchMedia(hover: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: query === '(hover: hover)' ? hover : false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false },
  })) as unknown as typeof window.matchMedia
}

describe('readProbeInfo — диагностические сведения об экране и браузере', () => {
  beforeEach(() => {
    setMatchMedia(false)
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true })
  })

  afterEach(() => {
    setMediaSource(undefined)
    vi.restoreAllMocks()
    document.documentElement.style.fontSize = ''
  })

  it('собирает строки про окно, экран, DPR и шрифт', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true })
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
    Object.defineProperty(window.screen, 'width', { value: 1920, configurable: true })
    Object.defineProperty(window.screen, 'height', { value: 1080, configurable: true })
    document.documentElement.style.fontSize = '20px'

    const rows = readProbeInfo()
    expect(valueOf(rows, 'Viewport (CSS px)')).toBe('1280 × 720')
    expect(valueOf(rows, 'Screen (px)')).toBe('1920 × 1080')
    expect(valueOf(rows, 'DPR')).toBe('2')
    expect(valueOf(rows, '1rem')).toBe('20px')
  })

  it('сообщает о hover/touch и распознавании телевизора', () => {
    setMatchMedia(true)
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    let rows = readProbeInfo()
    expect(valueOf(rows, 'hover')).toBe('✓')
    expect(valueOf(rows, 'touch')).toBe('✓')
    expect(valueOf(rows, 'TV?')).toBe('—')

    setMatchMedia(false)
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1920, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 1080, configurable: true })
    rows = readProbeInfo()
    expect(valueOf(rows, 'hover')).toBe('—')
    expect(valueOf(rows, 'touch')).toBe('—')
    expect(valueOf(rows, 'TV?')).toBe('✓')
  })

  it('без MediaSource показывает прочерк, с ним — поддержку кодека', () => {
    setMediaSource(undefined)
    expect(valueOf(readProbeInfo(), 'MediaSource (hls.js)')).toBe('—')

    const supported = vi.fn(() => true)
    setMediaSource({ isTypeSupported: supported })
    expect(valueOf(readProbeInfo(), 'MediaSource (hls.js)')).toBe('✓')
    expect(supported).toHaveBeenCalledWith('video/mp4; codecs="avc1.42E01E,mp4a.40.2"')

    setMediaSource({ isTypeSupported: () => false })
    expect(valueOf(readProbeInfo(), 'MediaSource (hls.js)')).toBe('✗')
  })

  it('HLS native зависит от canPlayType, пустая строка превращается в прочерк', () => {
    vi.spyOn(HTMLVideoElement.prototype, 'canPlayType').mockReturnValue('maybe')
    expect(valueOf(readProbeInfo(), 'HLS native')).toBe('maybe')
    vi.spyOn(HTMLVideoElement.prototype, 'canPlayType').mockReturnValue('')
    expect(valueOf(readProbeInfo(), 'HLS native')).toBe('—')
  })

  it('проверяет доступность localStorage и отдаёт прочерк при ошибке', () => {
    expect(valueOf(readProbeInfo(), 'localStorage')).toBe('✓')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(valueOf(readProbeInfo(), 'localStorage')).toBe('—')
  })

  it('отдаёт User-Agent или прочерк, если его нет', () => {
    expect(readProbeInfo().some((r) => r.label === 'User-Agent')).toBe(true)
    expect(valueOf(readProbeInfo(), 'User-Agent')).toBe(navigator.userAgent || '—')
    Object.defineProperty(navigator, 'userAgent', { value: '', configurable: true })
    expect(valueOf(readProbeInfo(), 'User-Agent')).toBe('—')
  })
})

describe('describeActiveElement — чем занят фокус', () => {
  it('пустой фокус на body описывается как body', () => {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    expect(describeActiveElement()).toBe('body')
  })

  it('берёт aria-label или текст элемента и обрезает до 24 символов', () => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', '  Кнопка меню  ')
    document.body.appendChild(button)
    button.focus()
    expect(describeActiveElement()).toBe('button «Кнопка меню»')

    const link = document.createElement('a')
    link.href = '#test'
    const longText = 'Очень длинный текст ссылки, который не влезает целиком'
    link.textContent = longText
    document.body.appendChild(link)
    link.focus()
    expect(describeActiveElement()).toBe(`a «${longText.slice(0, 24)}»`)

    const empty = document.createElement('input')
    document.body.appendChild(empty)
    empty.focus()
    expect(describeActiveElement()).toBe('input')
    button.remove()
    link.remove()
    empty.remove()
  })
})
