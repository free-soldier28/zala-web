// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { EpgPage } from './EpgPage'
import { epgKeyFor, useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { fmtDay, useLang } from '../i18n'
import type { Channel, EpgDay, Programme } from '../api/types'

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = []
  callback: IntersectionObserverCallback
  options?: IntersectionObserverInit
  observed: Element[] = []
  disconnected = false
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.options = options
    MockIntersectionObserver.instances.push(this)
  }
  observe(el: Element) { this.observed.push(el) }
  unobserve() {}
  disconnect() { this.disconnected = true }
  takeRecords() { return [] }
  trigger(entries: Array<{ target: Element; isIntersecting: boolean }>) {
    this.callback(entries as unknown as IntersectionObserverEntry[], this as unknown as IntersectionObserver)
  }
}

const origMatchMedia = window.matchMedia
const origScrollTo = HTMLElement.prototype.scrollTo

function makeChannel(id: string, overrides: Partial<Channel> = {}): Channel {
  return {
    id,
    number: Number(id.replace(/\D/g, '')) || 1,
    name: id === 'ch-1' ? 'Первый' : 'Второй',
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: `https://example.com/${id}.m3u8`,
    ...overrides,
  }
}

const at = (h: number, m = 0, day = 23) => new Date(2026, 11, day, h, m).getTime()
const dayStart = new Date(2026, 11, 23).getTime()

function programme(id: string, title: string, start: number, stop: number, channelId = 'ch-1'): Programme {
  return { id, channelId, title, genre: 'Общие', start, stop }
}

const pastProgramme = programme('p-past', 'Прошлая', at(10), at(11))
const nowProgramme = programme('p-now', 'Текущая', at(11, 30), at(13))
const futureProgramme = programme('p-future', 'Будущая', at(13), at(14))
const spillProgramme = programme('p-spill', 'Поздняя', at(23, 0, 22), dayStart)
const tomorrowProgramme = programme('p-tomorrow', 'Завтрашняя', at(10, 0, 24), at(11, 0, 24))

const todayEpg: EpgDay = {
  channelId: 'ch-1',
  dateStart: dayStart,
  programmes: [spillProgramme, pastProgramme, nowProgramme, futureProgramme],
}
const tomorrowEpg: EpgDay = {
  channelId: 'ch-1',
  dateStart: dayStart + 24 * 3600_000,
  programmes: [tomorrowProgramme],
}

let load: Mock<() => Promise<void>>
let ensureEpg: Mock<(channel: Channel, date: Date) => EpgDay | undefined>
let mqListener: ((ev?: unknown) => void) | null
let mqMatches: boolean
let mqAdd: ReturnType<typeof vi.fn>
let mqRemove: ReturnType<typeof vi.fn>
let scrollTo: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 23, 12, 0, 0))
  localStorage.clear()
  window.location.hash = ''
  MockIntersectionObserver.instances = []
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)

  mqListener = null
  mqMatches = true
  mqAdd = vi.fn((type: string, cb: () => void) => { if (type === 'change') mqListener = cb })
  mqRemove = vi.fn()
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn(() => ({
      get matches() { return mqMatches },
      media: '(min-width: 640px)',
      onchange: null,
      addEventListener: mqAdd,
      removeEventListener: mqRemove,
      addListener() {},
      removeListener() {},
      dispatchEvent() { return false },
    })),
    configurable: true,
    writable: true,
  })

  scrollTo = vi.fn()
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    value: scrollTo,
    configurable: true,
    writable: true,
  })

  useLang.setState({ lang: 'ru' })
  usePlayer.setState({ currentChannelId: null, timeshiftStart: null })

  load = vi.fn(async () => {})
  ensureEpg = vi.fn((_channel: Channel, _date: Date): EpgDay | undefined => undefined)
  const map = new Map<string, EpgDay>([
    [epgKeyFor('ch-1', new Date(2026, 11, 23)), todayEpg],
    [epgKeyFor('ch-1', new Date(2026, 11, 24)), tomorrowEpg],
  ])
  useChannels.setState({
    channels: [makeChannel('ch-1'), makeChannel('ch-2')],
    categories: [],
    activeCategory: 'Все',
    search: '',
    loading: false,
    epgByChannelDate: map,
    epgSettled: new Set([
      epgKeyFor('ch-1', new Date(2026, 11, 23)),
      epgKeyFor('ch-1', new Date(2026, 11, 24)),
    ]),
    load,
    ensureEpg,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true, writable: true })
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: origScrollTo, configurable: true, writable: true })
  vi.restoreAllMocks()
})

function programmeButton(title: string): HTMLElement {
  const btn = screen.getAllByRole('button').find((b) => b.textContent?.includes(title))
  if (!btn) throw new Error(`button not found: ${title}`)
  return btn
}

describe('EpgPage', () => {
  it('рисует сетку каналов, часы и кнопки дней', () => {
    render(<EpgPage />)

    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Первый')).toBeTruthy()
    expect(screen.getByText('Второй')).toBeTruthy()
    expect(screen.getByText('00:00')).toBeTruthy()
    expect(screen.getByText('23:00')).toBeTruthy()

    const dayButtons = screen.getAllByRole('button').filter((b) => /Сегодня|Завтра|,/.test(b.textContent ?? ''))
    expect(dayButtons).toHaveLength(7)
    expect(dayButtons[0].textContent).toBe('Сегодня')
    expect(dayButtons[1].textContent).toBe('Завтра')
    expect(dayButtons[2].textContent).toBe(fmtDay(new Date(2026, 11, 25).getTime()))
    expect(dayButtons[0].className).toContain('bg-surface-2')
  })

  it('рисует передачи дня, подсвечивает текущую и отбрасывает передачи прошлых суток', () => {
    const { container } = render(<EpgPage />)

    expect(programmeButton('Прошлая')).toBeTruthy()
    expect(programmeButton('Текущая')).toBeTruthy()
    expect(programmeButton('Будущая')).toBeTruthy()
    expect(screen.queryByText(/Поздняя/)).toBeNull()

    const current = programmeButton('Текущая')
    expect(current.className).toContain('font-semibold')
    expect(current.getAttribute('title')).toBe('11:30–13:00 Текущая')
    expect(programmeButton('Будущая').className).not.toContain('font-semibold')

    // ширина и смещение блоков считаются от начала суток
    expect(programmeButton('Будущая').style.left).toBe(`${13 * 160 + 1}px`)
    expect(programmeButton('Будущая').style.width).toBe(`${160 - 2}px`)
    expect(container.querySelector('.bg-live')).toBeTruthy()
  })

  it('переключает день и показывает программу выбранных суток', () => {
    const { container } = render(<EpgPage />)
    expect(programmeButton('Текущая')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Завтра' }))

    expect(screen.getByRole('button', { name: 'Завтра' }).className).toContain('bg-surface-2')
    expect(programmeButton('Завтрашняя')).toBeTruthy()
    expect(screen.queryByText(/Текущая/)).toBeNull()
    expect(container.querySelector('.bg-live')).toBeNull()
    expect(scrollTo).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Сегодня' }))
    expect(programmeButton('Текущая')).toBeTruthy()
  })

  it('выбирает будущую передачу для эфира', () => {
    render(<EpgPage />)

    fireEvent.click(programmeButton('Будущая'))

    expect(usePlayer.getState().currentChannelId).toBe('ch-1')
    expect(usePlayer.getState().timeshiftStart).toBeNull()
    expect(localStorage.getItem('zala-web.lastChannel')).toBe('ch-1')
  })

  it('клик по прошедшей передаче включает архив и ведёт в плеер', () => {
    render(<EpgPage />)

    fireEvent.click(programmeButton('Прошлая'))

    expect(usePlayer.getState().currentChannelId).toBe('ch-1')
    expect(usePlayer.getState().timeshiftStart).toBe(pastProgramme.start)
    expect(window.location.hash).toBe('#/player')
  })

  it('для взрослого канала не запоминает выбор', () => {
    const adult = makeChannel('ch-2', { name: 'Взрослый', adult: true })
    useChannels.setState({
      channels: [adult],
      epgByChannelDate: new Map([
        [epgKeyFor('ch-2', new Date(2026, 11, 23)), {
          channelId: 'ch-2',
          dateStart: dayStart,
          programmes: [programme('a-1', 'Взрослая передача', at(13), at(14), 'ch-2')],
        }],
      ]),
      epgSettled: new Set([epgKeyFor('ch-2', new Date(2026, 11, 23))]),
    })
    render(<EpgPage />)

    fireEvent.click(programmeButton('Взрослая передача'))

    expect(usePlayer.getState().currentChannelId).toBe('ch-2')
    expect(usePlayer.getState().timeshiftStart).toBeNull()
    expect(localStorage.getItem('zala-web.lastChannel')).toBeNull()
  })

  it('показывает заглушку для незагруженной строки и убирает её после ответа', () => {
    useChannels.setState({
      epgByChannelDate: new Map([[epgKeyFor('ch-1', new Date(2026, 11, 23)), todayEpg]]),
      epgSettled: new Set([epgKeyFor('ch-1', new Date(2026, 11, 23))]),
    })
    const first = render(<EpgPage />)
    // у ch-2 нет программы и он ещё не «успокоился» — рисуем скелетон
    const row2 = first.container.querySelector('[data-channel-id="ch-2"]') as HTMLElement
    expect(row2.querySelector('.animate-pulse')).toBeTruthy()
    first.unmount()

    useChannels.setState({
      epgSettled: new Set([
        epgKeyFor('ch-1', new Date(2026, 11, 23)),
        epgKeyFor('ch-2', new Date(2026, 11, 23)),
      ]),
    })
    const second = render(<EpgPage />)
    const row2Again = second.container.querySelector('[data-channel-id="ch-2"]') as HTMLElement
    expect(row2Again.querySelector('.animate-pulse')).toBeNull()
  })

  it('показывает скелетон и для пустого списка каналов не падает', () => {
    useChannels.setState({ channels: [] })
    const { container } = render(<EpgPage />)

    expect(container.querySelector('[data-channel-id]')).toBeNull()
  })

  it('подгружает программу видимых строк и текущего канала', async () => {
    usePlayer.setState({ currentChannelId: 'ch-2' })
    const { container } = render(<EpgPage />)

    // текущий канал запрашивается сразу, даже вне экрана
    expect(ensureEpg).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-2' }), expect.any(Date))

    const io = MockIntersectionObserver.instances[0]
    expect(io).toBeTruthy()
    expect(io.observed).toHaveLength(2)
    expect(io.options?.rootMargin).toBe('360px 0px')

    const row1 = container.querySelector('[data-channel-id="ch-1"]') as HTMLElement
    act(() => {
      io.trigger([
        { target: row1, isIntersecting: true },
        { target: document.createElement('div'), isIntersecting: true },
      ])
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(60) })

    expect(ensureEpg).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-1' }), expect.any(Date))

    act(() => io.trigger([{ target: row1, isIntersecting: false }]))
    expect(ensureEpg).toHaveBeenCalled()
  })

  it('адаптируется к ширине экрана через matchMedia', () => {
    const { container } = render(<EpgPage />)
    const channelCol = () => container.querySelector('[data-channel-id="ch-1"]')!.firstElementChild as HTMLElement

    expect(mqAdd).toHaveBeenCalledWith('change', expect.any(Function))
    expect(channelCol().style.width).toBe('220px')

    mqMatches = false
    act(() => mqListener?.())
    expect(channelCol().style.width).toBe('128px')

    cleanup()
    expect(mqRemove).toHaveBeenCalledWith('change', expect.any(Function))
  })

  it('прокручивает к линии «сейчас» и обновляет время по таймеру', async () => {
    usePlayer.setState({ currentChannelId: null })
    const { container } = render(<EpgPage />)
    const nowLine = container.querySelector('.bg-live') as HTMLElement
    const initialLeft = nowLine.style.left

    expect(scrollTo).toHaveBeenCalledWith({ left: 0 })

    await act(async () => { vi.advanceTimersByTime(60_000) })

    expect(nowLine.style.left).not.toBe(initialLeft)
  })
})
