// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { Channel, EpgDay, Programme } from '../api/types'
import { useLang } from '../i18n'

const mocks = vi.hoisted(() => {
  const channelsState = {
    channels: [] as Channel[],
    epgByChannelDate: new Map<string, EpgDay>(),
    epgSettled: new Set<string>(),
    load: vi.fn(async () => {}),
    ensureEpg: vi.fn(),
  }
  const playerState = {
    currentChannelId: null as string | null,
    setChannel: vi.fn(),
  }
  const archive = {
    read: vi.fn(),
    measure: vi.fn(),
  }
  return {
    channelsState,
    playerState,
    archive,
    useChannels: (selector: (s: typeof channelsState) => unknown) => selector(channelsState),
    usePlayer: (selector: (s: typeof playerState) => unknown) => selector(playerState),
  }
})

vi.mock('../store/channels', () => ({
  useChannels: mocks.useChannels,
  epgKeyFor: (id: string, d: Date) => `${id}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
}))

vi.mock('../store/player', () => ({ usePlayer: mocks.usePlayer }))

vi.mock('../api/real/archive', () => ({
  readArchiveDepth: (...args: unknown[]) => mocks.archive.read(...args),
  measureArchiveDepth: (...args: unknown[]) => mocks.archive.measure(...args),
}))

import { useCurrentChannel } from './useCurrentChannel'

function channel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'mock-1',
    number: 1,
    name: 'Канал',
    category: 'Общие',
    genre: 'Общие',
    hd: false,
    colorSeed: '6d8fa3',
    streamUrl: 'https://example.com/live.m3u8',
    ...overrides,
  }
}

function epgKey(id: string, date: Date): string {
  return `${id}|${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function programme(id: string, channelId: string, start: number, stop: number): Programme {
  return { id, channelId, title: id, genre: 'Общие', start, stop }
}

function resetMocks() {
  mocks.channelsState.channels = []
  mocks.channelsState.epgByChannelDate = new Map()
  mocks.channelsState.epgSettled = new Set()
  mocks.channelsState.load = vi.fn(async () => {})
  mocks.channelsState.ensureEpg = vi.fn(() => undefined as EpgDay | undefined)
  mocks.playerState.currentChannelId = null
  mocks.playerState.setChannel = vi.fn()
  mocks.archive.read = vi.fn(() => undefined as number | undefined)
  mocks.archive.measure = vi.fn(async () => 0)
}

function setChannelsState(patch: Partial<typeof mocks.channelsState>) {
  Object.assign(mocks.channelsState, patch)
}

function setPlayerState(patch: Partial<typeof mocks.playerState>) {
  Object.assign(mocks.playerState, patch)
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  localStorage.clear()
  useLang.getState().setLang('ru')
  resetMocks()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  useLang.getState().setLang('ru')
})

describe('useCurrentChannel — загрузка и валидация канала', () => {
  it('запрашивает загрузку каналов при монтировании и находит текущий канал', () => {
    const ch = channel({ id: 'c-1' })
    mocks.channelsState.channels = [ch]
    mocks.playerState.currentChannelId = 'c-1'

    const { result } = renderHook(() => useCurrentChannel())

    expect(mocks.channelsState.load).toHaveBeenCalledTimes(1)
    expect(result.current.channel).toBe(ch)
    expect(mocks.playerState.setChannel).not.toHaveBeenCalled()
    expect(result.current.programmes).toEqual([])
    expect(result.current.now).toBeUndefined()
    expect(result.current.next).toBeUndefined()
    expect(result.current.restOfDay).toEqual([])
  })

  it('подставляет первый невзрослый канал, если сохранённый канал не найден', () => {
    const adult = channel({ id: 'adult', adult: true })
    const normal = channel({ id: 'normal' })
    mocks.channelsState.channels = [adult, normal]
    mocks.playerState.currentChannelId = 'missing'

    renderHook(() => useCurrentChannel())

    expect(mocks.playerState.setChannel).toHaveBeenCalledWith('normal')
  })

  it('если все каналы для взрослых, берёт первый из списка', () => {
    mocks.channelsState.channels = [channel({ id: 'a1', adult: true }), channel({ id: 'a2', adult: true })]

    renderHook(() => useCurrentChannel())

    expect(mocks.playerState.setChannel).toHaveBeenCalledWith('a1')
  })

  it('заменяет взрослый канал, восстановленный из старого хранилища', () => {
    const adult = channel({ id: 'old-adult', adult: true })
    const normal = channel({ id: 'normal' })
    mocks.channelsState.channels = [adult, normal]
    mocks.playerState.currentChannelId = 'old-adult'

    renderHook(() => useCurrentChannel())

    expect(mocks.playerState.setChannel).toHaveBeenCalledWith('normal')
  })

  it('не трогает взрослый канал, выбранный пользователем после проверки', () => {
    const normal = channel({ id: 'normal' })
    const adult = channel({ id: 'adult', adult: true })
    mocks.channelsState.channels = [normal, adult]
    mocks.playerState.currentChannelId = 'normal'

    const { rerender } = renderHook(() => useCurrentChannel())
    expect(mocks.playerState.setChannel).not.toHaveBeenCalled()

    setPlayerState({ currentChannelId: 'adult' })
    rerender()

    expect(mocks.playerState.setChannel).not.toHaveBeenCalled()
  })

  it('ждёт появления списка каналов, если он загрузился не сразу', () => {
    mocks.channelsState.channels = []
    mocks.playerState.currentChannelId = null

    const { rerender } = renderHook(() => useCurrentChannel())
    expect(mocks.playerState.setChannel).not.toHaveBeenCalled()

    setChannelsState({ channels: [channel({ id: 'c-1' })] })
    rerender()

    expect(mocks.playerState.setChannel).toHaveBeenCalledWith('c-1')
  })
})

describe('useCurrentChannel — программа передач', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0))
  })

  it('для реального канала запрашивает вчера и завтра, а при смене языка — снова', () => {
    const real = channel({ id: 'r1', source: 'real' })
    mocks.channelsState.channels = [real]
    mocks.playerState.currentChannelId = 'r1'

    renderHook(() => useCurrentChannel())

    const dates = () => mocks.channelsState.ensureEpg.mock.calls.map((c) => (c[1] as Date).getDate())
    expect(dates()).toContain(17)
    expect(dates()).toContain(19)
    expect(dates()).toContain(18)
    const before = dates().filter((d) => d === 17).length

    act(() => {
      useLang.getState().setLang('en')
    })
    expect(dates().filter((d) => d === 17).length).toBeGreaterThan(before)
  })

  it('для демо-канала не запрашивает соседние дни', () => {
    const demo = channel({ id: 'd1' })
    mocks.channelsState.channels = [demo]
    mocks.playerState.currentChannelId = 'd1'

    renderHook(() => useCurrentChannel())

    const dates = mocks.channelsState.ensureEpg.mock.calls.map((c) => (c[1] as Date).getDate())
    expect(dates).toEqual([18])
  })

  it('склеивает программы трёх дней и вычисляет сейчас, далее и остаток дня', () => {
    const ch = channel({ id: 'c1' })
    const now = Date.now()
    const HOUR = 3600_000
    const prevDay = new Date(2026, 11, 17)
    const today = new Date(2026, 11, 18)

    const programmes = [
      programme('past', 'c1', now - 3 * HOUR, now - 2 * HOUR),
      programme('current', 'c1', now - HOUR, now + 0.5 * HOUR),
      ...Array.from({ length: 10 }, (_, i) =>
        programme(`next-${i}`, 'c1', now + (i + 1) * HOUR, now + (i + 2) * HOUR),
      ),
    ]
    mocks.channelsState.channels = [ch]
    mocks.playerState.currentChannelId = 'c1'
    mocks.channelsState.epgByChannelDate = new Map([
      [epgKey('c1', prevDay), {
        channelId: 'c1',
        dateStart: new Date(2026, 11, 17).getTime(),
        programmes: programmes.slice(0, 2),
      }],
      [epgKey('c1', today), {
        channelId: 'c1',
        dateStart: new Date(2026, 11, 18).getTime(),
        programmes: programmes.slice(2),
      }],
    ])
    mocks.channelsState.ensureEpg = vi.fn((_ch: Channel, d: Date) =>
      mocks.channelsState.epgByChannelDate.get(epgKey('c1', d)),
    )

    const { result } = renderHook(() => useCurrentChannel())

    expect(result.current.programmes).toHaveLength(12)
    expect(result.current.now?.id).toBe('current')
    expect(result.current.next?.id).toBe('next-0')
    // первая передача в restOfDay — текущая, после slice остаются следующие 7
    expect(result.current.restOfDay.map((p) => p.id)).toEqual([
      'next-0', 'next-1', 'next-2', 'next-3', 'next-4', 'next-5', 'next-6',
    ])
    expect(result.current.dayDates.prev.getDate()).toBe(17)
    expect(result.current.dayDates.today.getDate()).toBe(18)
    expect(result.current.dayDates.next.getDate()).toBe(19)
    expect(new Date(result.current.dayDates.today).getHours()).toBe(0)
  })

  it('epgPending зависит от наличия дня и отметки settled', () => {
    const ch = channel({ id: 'c1', source: 'real' })
    mocks.channelsState.channels = [ch]
    mocks.playerState.currentChannelId = 'c1'
    mocks.channelsState.ensureEpg = vi.fn(() => undefined)

    const { result, rerender } = renderHook(() => useCurrentChannel())
    expect(result.current.epgPending).toBe(true)

    mocks.channelsState.epgSettled = new Set([epgKey('c1', new Date())])
    rerender()
    expect(result.current.epgPending).toBe(false)

    const day: EpgDay = {
      channelId: 'c1',
      dateStart: new Date(2026, 11, 18).getTime(),
      programmes: [programme('p1', 'c1', Date.now() - 1000, Date.now() + 1000)],
    }
    setChannelsState({
      epgSettled: new Set(),
      epgByChannelDate: new Map([[epgKey('c1', new Date()), day]]),
    })
    rerender()
    expect(result.current.epgPending).toBe(false)
    expect(result.current.dayDates.today.getDate()).toBe(18)
  })

  it('без выбранного канала epgPending false', () => {
    mocks.channelsState.channels = [channel({ id: 'c1' })]
    mocks.playerState.currentChannelId = 'unknown'

    const { result } = renderHook(() => useCurrentChannel())

    expect(result.current.channel).toBeUndefined()
    expect(result.current.epgPending).toBe(false)
  })
})

describe('useCurrentChannel — таймер и архив', () => {
  it('обновляет nowTs каждые 30 секунд и очищает таймер при размонтировании', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0))
    const { result, unmount } = renderHook(() => useCurrentChannel())
    const first = result.current.nowTs
    expect(first).toBe(Date.now())

    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(result.current.nowTs).toBe(first + 30_000)

    unmount()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
  })

  it('для реального канала показывает кэш глубины и затем результат замера', async () => {
    let resolveMeasure!: (sec: number) => void
    const pending = new Promise<number>((resolve) => { resolveMeasure = resolve })
    const real = channel({ id: 'r1', source: 'real', streamUrl: 'https://example.com/r1.m3u8' })
    mocks.channelsState.channels = [real]
    mocks.playerState.currentChannelId = 'r1'
    mocks.archive.read = vi.fn(() => 1800)
    mocks.archive.measure = vi.fn(() => pending)

    const { result } = renderHook(() => useCurrentChannel())
    expect(mocks.archive.read).toHaveBeenCalledWith('r1')
    expect(mocks.archive.measure).toHaveBeenCalledWith('r1', 'https://example.com/r1.m3u8')
    expect(result.current.archiveDepth).toBe(1800)

    await act(async () => {
      resolveMeasure(3600)
      await pending
    })
    expect(result.current.archiveDepth).toBe(3600)
  })

  it('не обновляет состояние, если канал сменился до завершения замера', async () => {
    let resolveMeasure!: (sec: number) => void
    const pending = new Promise<number>((resolve) => { resolveMeasure = resolve })
    const real = channel({ id: 'r1', source: 'real', streamUrl: 'https://example.com/r1.m3u8' })
    const demo = channel({ id: 'd1' })
    mocks.channelsState.channels = [real, demo]
    mocks.playerState.currentChannelId = 'r1'
    mocks.archive.measure = vi.fn(() => pending)

    const { result, rerender } = renderHook(() => useCurrentChannel())

    setPlayerState({ currentChannelId: 'd1' })
    rerender()
    expect(result.current.channel).toBe(demo)
    expect(result.current.archiveDepth).toBeUndefined()

    await act(async () => {
      resolveMeasure(7200)
      await pending
    })
    expect(result.current.archiveDepth).toBeUndefined()
  })

  it('для демо-канала не читает и не измеряет архив', () => {
    const demo = channel({ id: 'd1' })
    mocks.channelsState.channels = [demo]
    mocks.playerState.currentChannelId = 'd1'

    const { result } = renderHook(() => useCurrentChannel())

    expect(result.current.archiveDepth).toBeUndefined()
    expect(mocks.archive.read).not.toHaveBeenCalled()
    expect(mocks.archive.measure).not.toHaveBeenCalled()
  })

  it('сбрасывает глубину архива при переходе на демо-канал', async () => {
    const real = channel({ id: 'r1', source: 'real' })
    const demo = channel({ id: 'd1' })
    mocks.channelsState.channels = [real, demo]
    mocks.playerState.currentChannelId = 'r1'
    mocks.archive.read = vi.fn(() => 900)
    mocks.archive.measure = vi.fn(async () => 900)

    const { result, rerender } = renderHook(() => useCurrentChannel())
    await flush()
    expect(result.current.archiveDepth).toBe(900)

    setPlayerState({ currentChannelId: 'd1' })
    rerender()
    await flush()
    expect(result.current.archiveDepth).toBeUndefined()
  })
})
