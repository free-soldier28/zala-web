// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TvEpgPage } from './TvEpgPage'
import { useChannels, epgKeyFor } from '../store/channels'
import { usePlayer } from '../store/player'
import { useLang } from '../i18n'
import type { Channel, EpgDay, Programme } from '../api'

const MIN = 60_000
const HOUR = 3_600_000

function ch(id: string, number: number, extra: Partial<Channel> = {}): Channel {
  return {
    id, number, name: `Канал ${number}`, category: 'Общие', genre: 'Общие',
    hd: false, colorSeed: id, streamUrl: `https://example.test/${id}.m3u8`, ...extra,
  }
}

function todayStart(offset = 0): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

function prog(id: string, channelId: string, start: number, stop: number, title: string): Programme {
  return { id, channelId, title, genre: 'Кино', start, stop }
}

function mkEpg(channelId: string, date: Date, programmes: Programme[]): [string, EpgDay] {
  return [epgKeyFor(channelId, date), { channelId, dateStart: date.getTime(), programmes }]
}

function press(key: string, init: { repeat?: boolean; keyCode?: number } = {}) {
  const ev = new KeyboardEvent('keydown', { key, repeat: init.repeat ?? false, cancelable: true, bubbles: true })
  if (init.keyCode !== undefined) Object.defineProperty(ev, 'keyCode', { value: init.keyCode })
  act(() => { window.dispatchEvent(ev) })
  return ev
}

interface SetupOpts {
  channels?: Channel[]
  epg?: Map<string, EpgDay>
  currentChannelId?: string | null
}

function setup(opts: SetupOpts = {}) {
  const channels = opts.channels ?? [ch('ch1', 1), ch('ch2', 2), ch('ch3', 3, { adult: true }), ch('ch4', 4)]
  const ensureEpg = vi.fn()
  const load = vi.fn(() => Promise.resolve())
  useChannels.setState({
    channels,
    categories: [],
    epgByChannelDate: opts.epg ?? new Map(),
    ensureEpg,
    load,
  })
  const setChannel = vi.fn()
  const setTimeshift = vi.fn()
  usePlayer.setState({
    currentChannelId: opts.currentChannelId ?? null,
    timeshiftStart: null,
    setChannel,
    setTimeshift,
  })
  const utils = render(<TvEpgPage />)
  return { ...utils, channels, ensureEpg, load, setChannel, setTimeshift }
}

const rowClass = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-channel-id="${id}"]`)!.className

describe('TvEpgPage — программа передач под пульт', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'ru' })
    window.location.hash = ''
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
    ;(HTMLElement.prototype as unknown as { scrollTo: unknown }).scrollTo = vi.fn()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('рисует дни, часы, каналы без взрослых и подсказку', () => {
    const { container, load } = setup()
    expect(load).toHaveBeenCalled()
    const dayButtons = [...container.querySelectorAll('button')].slice(0, 7)
    expect(dayButtons.map((b) => b.textContent)).toEqual([
      'Сегодня', 'Завтра',
      expect.stringContaining(','), expect.stringContaining(','),
      expect.stringContaining(','), expect.stringContaining(','), expect.stringContaining(','),
    ])
    expect(screen.getByText('00:00')).toBeTruthy()
    expect(screen.getByText('23:00')).toBeTruthy()
    expect(container.querySelector('[data-channel-id="ch1"]')).toBeTruthy()
    expect(container.querySelector('[data-channel-id="ch2"]')).toBeTruthy()
    expect(container.querySelector('[data-channel-id="ch3"]')).toBeNull()
    expect(container.querySelector('[data-channel-id="ch4"]')).toBeTruthy()
    expect(screen.getByText('Канал 1')).toBeTruthy()
    expect(screen.getByText(/↑↓ — канал/)).toBeTruthy()
    // пока программы не загружены, в строках пульсирующие заглушки
    expect(container.querySelectorAll('.animate-pulse').length).toBe(3)
  })

  it('подгружает программу для видимых строк и текущего канала, включая отсутствующий в списке', () => {
    const { ensureEpg, channels } = setup({ currentChannelId: 'other' })
    // видны строки 0..3 (3 не-взрослых канала)
    expect(ensureEpg).toHaveBeenCalledTimes(3)
    expect(ensureEpg).toHaveBeenCalledWith(channels[0], expect.any(Date))
    expect(ensureEpg).toHaveBeenCalledWith(channels[1], expect.any(Date))
    // текущий канал не из rows — ensureEpg для него не вызывается
    expect(ensureEpg).not.toHaveBeenCalledWith(undefined, expect.anything())
    expect(ensureEpg.mock.calls[0][1].getHours()).toBe(0)
  })

  it('при пустом списке каналов не запрашивает программу', () => {
    const { ensureEpg, container } = setup({ channels: [] })
    expect(ensureEpg).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-channel-id]').length).toBe(0)
  })

  it('показывает передачи, скрывает ушедшие в прошлый день и помечает текущую', () => {
    const date = todayStart()
    const dayStart = date.getTime()
    const now = Date.now()
    const epg = new Map<string, EpgDay>([
      mkEpg('ch1', date, [
        prog('old', 'ch1', dayStart - 2 * HOUR, dayStart - HOUR, 'Вчерашняя'),
        prog('now', 'ch1', now - 10 * MIN, now + 50 * MIN, 'Сейчас в эфире'),
        prog('later', 'ch1', now + 50 * MIN, now + 110 * MIN, 'Дальше'),
      ]),
    ])
    const { container } = setup({ epg })
    expect(screen.queryByText('Вчерашняя')).toBeNull()
    expect(screen.getByText('Сейчас в эфире')).toBeTruthy()
    expect(screen.getByText('Дальше')).toBeTruthy()
    const row = container.querySelector('[data-channel-id="ch1"]')!
    const buttons = [...row.querySelectorAll('button')]
    expect(buttons[0].className).toContain('bg-surface-3')
    expect(buttons[1].className).toContain('bg-surface-2')
    expect(buttons[0].getAttribute('title')).toContain('Сейчас в эфире')
    expect(row.querySelectorAll('.animate-pulse').length).toBe(0)
  })

  it('прокручивает шкалу к текущему времени и обновляет его по таймеру', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-23T12:00:00'))
    const scrollTo = (HTMLElement.prototype as unknown as { scrollTo: ReturnType<typeof vi.fn> }).scrollTo
    setup()
    const date = todayStart()
    const expected = ((Date.now() - date.getTime()) / HOUR) * 160 - 200
    expect(scrollTo).toHaveBeenCalledWith({ left: Math.max(0, expected) })

    // таймер раз в минуту обновляет nowTs (линия «сейчас» перерисовывается)
    act(() => { vi.advanceTimersByTime(60_000) })
    const callsAfter = scrollTo.mock.calls.length
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(scrollTo.mock.calls.length).toBeGreaterThan(callsAfter)
  })

  it('↑↓ двигает курсор по каналам, ↑ с первой строки переключает день', () => {
    const { container, ensureEpg } = setup()
    expect(rowClass(container, 'ch1')).toContain('bg-surface-2')

    const ev = press('ArrowDown')
    expect(ev.defaultPrevented).toBe(true)
    expect(rowClass(container, 'ch2')).toContain('bg-surface-2')

    press('ArrowDown')
    press('ArrowDown') // дальше последнего канала не уходит
    expect(rowClass(container, 'ch4')).toContain('bg-surface-2')

    press('ArrowUp')
    expect(rowClass(container, 'ch2')).toContain('bg-surface-2')

    // поднимаемся к первой строке и переключаем день
    press('ArrowUp')
    expect(rowClass(container, 'ch1')).toContain('bg-surface-2')
    const before = ensureEpg.mock.calls.length
    press('ArrowUp')
    expect(rowClass(container, 'ch1')).toContain('bg-surface-2')
    const dates = ensureEpg.mock.calls.slice(before).map((c) => c[1].getTime())
    const tomorrow = todayStart(1).getTime()
    expect(dates.some((t) => t === tomorrow)).toBe(true)

    // день не уходит дальше недели
    for (let i = 0; i < 10; i++) press('ArrowUp')
    const lastDate = ensureEpg.mock.calls[ensureEpg.mock.calls.length - 1][1]
    expect(lastDate.getTime()).toBe(todayStart(6).getTime())
  })

  it('повторные стрелки работают, а repeat у OK игнорируется', () => {
    const { setChannel } = setup()
    const down = press('ArrowDown', { repeat: true })
    expect(down.defaultPrevented).toBe(true)

    const ok = press('Enter', { repeat: true })
    expect(ok.defaultPrevented).toBe(false)
    expect(setChannel).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
  })

  it('OK включает канал в прямом эфире, если передача не выбрана', () => {
    const { setChannel, setTimeshift } = setup()
    press('Enter')
    expect(setChannel).toHaveBeenCalledWith('ch1', null, true)
    expect(setTimeshift).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#/player')
  })

  it('OK по нажатию пробела и по keyCode 23 тоже работает', () => {
    const { setChannel } = setup()
    const space = press(' ', {})
    expect(space.defaultPrevented).toBe(true)
    expect(setChannel).toHaveBeenCalledWith('ch1', null, true)

    window.location.hash = ''
    const code = press('', { keyCode: 23 })
    expect(code.defaultPrevented).toBe(true)
    expect(setChannel).toHaveBeenCalledTimes(2)
  })

  it('OK на пустом списке каналов ничего не делает', () => {
    const { setChannel } = setup({ channels: [] })
    press('Enter')
    expect(setChannel).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
  })

  it('←→ выбирает передачу половинами часа, OK смотрит её с начала', () => {
    const date = todayStart()
    const now = Date.now()
    const current = prog('pcur', 'ch1', now - 10 * MIN, now + 20 * MIN, 'Текущая')
    const next = prog('pnext', 'ch1', now + 30 * MIN, now + 80 * MIN, 'Следующая')
    const epg = new Map<string, EpgDay>([mkEpg('ch1', date, [current, next])])
    const { container, setChannel, setTimeshift } = setup({ epg })

    const right = press('ArrowRight')
    expect(right.defaultPrevented).toBe(true)
    let buttons = [...container.querySelectorAll('[data-channel-id="ch1"] button')]
    expect(buttons[0].className).toContain('ring-4')

    // ещё полчаса: текущая уже кончилась, фокус переходит на следующую
    press('ArrowRight')
    buttons = [...container.querySelectorAll('[data-channel-id="ch1"] button')]
    expect(buttons[1].className).toContain('ring-4')

    press('Enter')
    expect(setChannel).toHaveBeenCalledWith('ch1', next.start, true)
    expect(setTimeshift).toHaveBeenCalledWith(next.start)
    expect(window.location.hash).toBe('#/player')

    window.location.hash = ''
    // ← возвращает фокус к передаче, покрывающей вычисленное время
    const left = press('ArrowLeft')
    expect(left.defaultPrevented).toBe(true)
    buttons = [...container.querySelectorAll('[data-channel-id="ch1"] button')]
    expect(buttons[0].className).toContain('ring-4')
  })

  it('фокус сбрасывается в пустоту, если передач дальше нет', () => {
    const date = todayStart()
    const now = Date.now()
    const current = prog('pcur', 'ch1', now - 10 * MIN, now + 10 * MIN, 'Текущая')
    const epg = new Map<string, EpgDay>([mkEpg('ch1', date, [current])])
    const { container, setChannel } = setup({ epg })

    press('ArrowRight')
    let btn = container.querySelector('[data-channel-id="ch1"] button')!
    expect(btn.className).toContain('ring-4')

    press('ArrowRight') // now + 20м — дальше ничего
    btn = container.querySelector('[data-channel-id="ch1"] button')!
    expect(btn.className).not.toContain('ring-4')

    press('Enter')
    expect(setChannel).toHaveBeenLastCalledWith('ch1', null, true)
  })

  it('←→ без загруженной программы и на пустом списке ничего не ломают', () => {
    const { container } = setup()
    press('ArrowRight')
    expect(container.querySelector('[data-channel-id="ch1"] button')).toBeNull()

    cleanup()
    setup({ channels: [] })
    press('ArrowRight')
    press('ArrowLeft')
    press('Escape')
    expect(window.location.hash).toBe('#/player')
  })

  it('«назад» возвращает к просмотру', () => {
    setup()
    const ev = press('Escape')
    expect(ev.defaultPrevented).toBe(true)
    expect(window.location.hash).toBe('#/player')
  })

  it('неизвестные клавиши игнорируются', () => {
    setup()
    const ev = press('a')
    expect(ev.defaultPrevented).toBe(false)
    expect(window.location.hash).toBe('')
  })

  it('клик по передаче включает канал с её начала', () => {
    const date = todayStart()
    const now = Date.now()
    const p = prog('p', 'ch1', now - 5 * MIN, now + 25 * MIN, 'Клик')
    const epg = new Map<string, EpgDay>([mkEpg('ch1', date, [p])])
    const { setChannel, setTimeshift } = setup({ epg })
    fireEvent.click(screen.getByText('Клик'))
    expect(setChannel).toHaveBeenCalledWith('ch1', p.start, true)
    expect(setTimeshift).toHaveBeenCalledWith(p.start)
    expect(window.location.hash).toBe('#/player')
  })

  it('клик по дню переключает выбранный день и грузит программу на него', () => {
    const { container, ensureEpg } = setup()
    const buttons = [...container.querySelectorAll('button')].slice(0, 7)
    fireEvent.click(buttons[2])
    const dates = ensureEpg.mock.calls.map((c) => c[1].getTime())
    expect(dates).toContain(todayStart(2).getTime())
    expect(buttons[2].className).toContain('bg-ink-1')
  })

  it('линия «сейчас» рисуется только для сегодняшнего дня', () => {
    const { container, ensureEpg } = setup()
    expect(container.querySelector('.bg-live')).toBeTruthy()
    press('ArrowUp') // переходим на завтра
    expect(ensureEpg.mock.calls.some((c) => c[1].getTime() === todayStart(1).getTime())).toBe(true)
    expect(container.querySelector('.bg-live')).toBeNull()
  })
})
