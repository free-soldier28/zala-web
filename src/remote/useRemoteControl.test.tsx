// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useRemoteControl } from './useRemoteControl'
import type { RemoteTarget } from './commands'
import type { Channel } from '../api/types'
import type { Lang } from '../i18n'

const m = vi.hoisted(() => {
  const state = { handler: null as ((cmd: unknown) => void) | null }
  const unbind = vi.fn()
  return {
    state,
    unbind,
    loadControlConfig: vi.fn(),
    executeRemoteCommand: vi.fn(),
    getNativeBridge: vi.fn(),
    bindNativeCommandHandler: vi.fn((handler: (cmd: unknown) => void) => {
      state.handler = handler
      return unbind
    }),
    apiUrl: vi.fn((base: string, path: string) => `${base.replace(/\/+$/, '')}${path}`),
    authHeaders: vi.fn((token: string) => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    })),
    catalogPayload: vi.fn((channels: Channel[]) => ({ channels: channels.map((c) => ({ id: c.id })) })),
    eventsUrl: vi.fn((config: { url: string; token: string }) => `${config.url}/events?token=${config.token}`),
    statePayload: vi.fn((current: Channel | undefined) => ({ current: current?.id ?? null })),
    // те же паузы, что в настоящем transport
    nextReconnectDelay: vi.fn((failure: number) => [2000, 5000, 10_000, 30_000, 60_000][Math.min(Math.max(0, failure), 4)]),
  }
})

vi.mock('./config', () => ({ loadControlConfig: m.loadControlConfig }))
vi.mock('./commands', () => ({ executeRemoteCommand: m.executeRemoteCommand }))
vi.mock('./native', () => ({
  bindNativeCommandHandler: m.bindNativeCommandHandler,
  getNativeBridge: m.getNativeBridge,
}))
vi.mock('./transport', () => ({
  apiUrl: m.apiUrl,
  authHeaders: m.authHeaders,
  catalogPayload: m.catalogPayload,
  eventsUrl: m.eventsUrl,
  nextReconnectDelay: m.nextReconnectDelay,
  statePayload: m.statePayload,
  CATALOG_PATH: '/api/v1/zala/device/catalog',
  STATE_PATH: '/api/v1/zala/device/state',
}))

class MockEventSource {
  /** EventSource.CLOSED по спецификации */
  static CLOSED = 2
  static instances: MockEventSource[] = []
  static throwOnConstruct = false
  url: string
  closed = false
  /** 0 = CONNECTING: браузер сам переподключается после обрыва сети */
  readyState = 0
  onopen: ((ev: Event) => void) | null = null
  onerror: ((ev: Event) => void) | null = null
  listeners = new Map<string, Set<(ev: any) => void>>()
  constructor(url: string) {
    if (MockEventSource.throwOnConstruct) throw new Error('EventSource недоступен')
    this.url = url
    MockEventSource.instances.push(this)
  }
  addEventListener(type: string, cb: (ev: any) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(cb)
  }
  removeEventListener(type: string, cb: (ev: any) => void) {
    this.listeners.get(type)?.delete(cb)
  }
  emit(type: string, ev: any = {}) {
    for (const cb of [...(this.listeners.get(type) ?? [])]) cb(ev)
  }
  close() { this.closed = true }
}

function makeChannel(id: string, overrides: Partial<Channel> = {}): Channel {
  return {
    id,
    number: Number(id.replace(/\D/g, '')) || 1,
    name: id,
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: `https://example.com/${id}.m3u8`,
    ...overrides,
  }
}

function makeTarget(overrides: Partial<RemoteTarget> = {}): RemoteTarget {
  const channels = [makeChannel('ch-1'), makeChannel('ch-2')]
  return {
    channels,
    current: channels[0],
    selectChannel: vi.fn(),
    stepChannel: vi.fn(),
    getApi: vi.fn(() => null),
    getLanguage: vi.fn(() => 'ru' as Lang),
    setLanguage: vi.fn(),
    isFavorite: vi.fn(() => true),
    addFavorite: vi.fn(),
    removeFavorite: vi.fn(),
    ...overrides,
  }
}

const config = { url: 'https://control.example.com', token: 'tv-token' }
let bridge: { reportState: ReturnType<typeof vi.fn>; reportCatalog: ReturnType<typeof vi.fn> }
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  m.state.handler = null
  m.loadControlConfig.mockReturnValue(null)
  m.getNativeBridge.mockReturnValue(null)
  m.statePayload.mockImplementation((current: Channel | undefined) => ({ current: current?.id ?? null }))
  bridge = { reportState: vi.fn(), reportCatalog: vi.fn() }
  fetchMock = vi.fn(() => Promise.resolve({ ok: true }))
  MockEventSource.instances = []
  MockEventSource.throwOnConstruct = false
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useRemoteControl — нативный мост Android TV', () => {
  it('при монтировании отдаёт каталог и состояние, затем шлёт состояние по таймеру', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const api = { playing: true, muted: false, volume: 0.7, status: 'ready', lagSec: 0, archiveOn: false } as any
    const target = makeTarget({ getApi: vi.fn(() => api) })

    const { unmount } = renderHook(() => useRemoteControl(target))

    expect(m.bindNativeCommandHandler).toHaveBeenCalledTimes(1)
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(1)
    expect(JSON.parse(bridge.reportCatalog.mock.calls[0][0])).toEqual({ channels: [{ id: 'ch-1' }, { id: 'ch-2' }] })
    expect(bridge.reportState).toHaveBeenCalledTimes(1)
    expect(JSON.parse(bridge.reportState.mock.calls[0][0])).toEqual({ current: 'ch-1' })
    expect(m.statePayload).toHaveBeenCalledWith(target.current, api, { language: 'ru', favorite: true })
    expect(m.catalogPayload).toHaveBeenCalledWith(target.channels)

    act(() => { vi.advanceTimersByTime(10_000) })
    expect(bridge.reportState).toHaveBeenCalledTimes(2)

    unmount()
    expect(m.unbind).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(20_000) })
    expect(bridge.reportState).toHaveBeenCalledTimes(2)
  })

  it('исполняет команды из моста и повторно рапортует состояние через 150 мс', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget()
    renderHook(() => useRemoteControl(target))
    expect(bridge.reportState).toHaveBeenCalledTimes(1)

    const cmd = { action: 'channel_next' }
    act(() => m.state.handler!(cmd))

    expect(m.executeRemoteCommand).toHaveBeenCalledWith(cmd, target)
    expect(bridge.reportState).toHaveBeenCalledTimes(2)

    act(() => { vi.advanceTimersByTime(150) })
    expect(bridge.reportState).toHaveBeenCalledTimes(3)
  })

  it('игнорирует некорректные команды из моста', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget()
    renderHook(() => useRemoteControl(target))

    act(() => m.state.handler!(null))
    act(() => m.state.handler!('str'))
    act(() => m.state.handler!(42))

    expect(m.executeRemoteCommand).not.toHaveBeenCalled()
    expect(bridge.reportState).toHaveBeenCalledTimes(1)
  })

  it('передаёт избранное false, если текущего канала нет', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget({ current: undefined })
    renderHook(() => useRemoteControl(target))

    expect(m.statePayload).toHaveBeenCalledWith(undefined, null, { language: 'ru', favorite: false })
    expect(target.isFavorite).not.toHaveBeenCalled()
  })

  it('при смене канала сразу рапортует о новом состоянии', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget()
    const { rerender } = renderHook(({ t }) => useRemoteControl(t), { initialProps: { t: target } })
    expect(bridge.reportState).toHaveBeenCalledTimes(1)

    const ch2 = target.channels[1]
    const nextTarget = makeTarget({
      channels: target.channels,
      current: ch2,
      isFavorite: vi.fn(() => false),
    })
    rerender({ t: nextTarget })

    expect(bridge.reportState).toHaveBeenCalledTimes(2)
    expect(m.statePayload).toHaveBeenLastCalledWith(ch2, null, { language: 'ru', favorite: false })

    rerender({ t: makeTarget({ channels: target.channels, current: undefined }) })
    expect(bridge.reportState).toHaveBeenCalledTimes(2)
  })

  it('отдаёт каталог заново, когда список каналов изменился после подключения', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget()
    const { rerender } = renderHook(({ t }) => useRemoteControl(t), { initialProps: { t: target } })
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(1)

    // подключение живёт на уровне App и монтируется раньше загрузки каналов
    const grown = [...target.channels, makeChannel('ch-3')]
    rerender({ t: makeTarget({ channels: grown, current: grown[0] }) })
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(2)
    expect(m.catalogPayload).toHaveBeenLastCalledWith(grown)

    // тот же список в новом массиве — повторного отчёта нет
    rerender({ t: makeTarget({ channels: [...grown], current: grown[0] }) })
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(2)
  })

  it('возвращает функцию досылки состояния и убирает её при размонтировании', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const { result, unmount } = renderHook(() => useRemoteControl(makeTarget()))
    expect(bridge.reportState).toHaveBeenCalledTimes(1)
    act(() => result.current.report())
    expect(bridge.reportState).toHaveBeenCalledTimes(2)
    unmount()
    act(() => result.current.report())
    expect(bridge.reportState).toHaveBeenCalledTimes(2)
  })

  it('после размонтирования отложенный отчёт не отправляется', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    const target = makeTarget()
    const { unmount } = renderHook(() => useRemoteControl(target))

    act(() => m.state.handler!({ action: 'play' }))
    expect(bridge.reportState).toHaveBeenCalledTimes(2)

    unmount()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(bridge.reportState).toHaveBeenCalledTimes(2)
  })

  it('нативный мост имеет приоритет над SSE, даже если настройки заданы', () => {
    m.getNativeBridge.mockReturnValue(bridge)
    m.loadControlConfig.mockReturnValue(config)
    vi.stubGlobal('EventSource', MockEventSource)
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => useRemoteControl(makeTarget()))

    expect(MockEventSource.instances).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(bridge.reportState).toHaveBeenCalledTimes(1)
  })
})

describe('useRemoteControl — браузерный SSE', () => {
  beforeEach(() => {
    m.getNativeBridge.mockReturnValue(null)
    m.loadControlConfig.mockReturnValue(config)
    vi.stubGlobal('EventSource', MockEventSource)
    vi.stubGlobal('fetch', fetchMock)
  })

  it('подключается к SSE и отправляет каталог/состояние при открытии', () => {
    const target = makeTarget()
    renderHook(() => useRemoteControl(target))

    expect(m.loadControlConfig).toHaveBeenCalledTimes(1)
    expect(m.eventsUrl).toHaveBeenCalledWith(config)
    expect(MockEventSource.instances).toHaveLength(1)
    const es = MockEventSource.instances[0]
    expect(es.url).toBe('https://control.example.com/events?token=tv-token')
    expect(es.listeners.get('hello')?.size).toBe(1)
    expect(es.listeners.get('command')?.size).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()

    act(() => es.onopen?.(new Event('open')))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [catalogUrl, catalogInit] = fetchMock.mock.calls[0]
    expect(catalogUrl).toBe('https://control.example.com/api/v1/zala/device/catalog')
    expect(catalogInit).toEqual({
      method: 'POST',
      headers: { Authorization: 'Bearer tv-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels: [{ id: 'ch-1' }, { id: 'ch-2' }] }),
    })
    const [stateUrl, stateInit] = fetchMock.mock.calls[1]
    expect(stateUrl).toBe('https://control.example.com/api/v1/zala/device/state')
    expect(JSON.parse(stateInit.body)).toEqual({ current: 'ch-1' })
    expect(m.statePayload).toHaveBeenCalledWith(target.current, null, { language: 'ru', favorite: true })
  })

  it('обрабатывает событие hello', () => {
    renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]

    act(() => es.emit('hello'))

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('при изменении списка каналов заново отправляет каталог', () => {
    const target = makeTarget()
    const { rerender } = renderHook(({ t }) => useRemoteControl(t), { initialProps: { t: target } })
    MockEventSource.instances[0].onopen?.(new Event('open'))
    fetchMock.mockClear()

    const grown = [...target.channels, makeChannel('ch-3')]
    rerender({ t: makeTarget({ channels: grown, current: grown[0] }) })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://control.example.com/api/v1/zala/device/catalog')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      channels: [{ id: 'ch-1' }, { id: 'ch-2' }, { id: 'ch-3' }],
    })
  })

  it('исполняет JSON-команду и шлёт состояние дважды', () => {
    const target = makeTarget()
    renderHook(() => useRemoteControl(target))
    const es = MockEventSource.instances[0]

    act(() => es.emit('command', { data: JSON.stringify({ action: 'play' }) }))

    expect(m.executeRemoteCommand).toHaveBeenCalledWith({ action: 'play' }, target)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    act(() => { vi.advanceTimersByTime(150) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('игнорирует команду с некорректным JSON', () => {
    renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]

    act(() => es.emit('command', { data: '{not json' }))

    expect(m.executeRemoteCommand).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('перестаёт рапорты о смене канала после ошибки соединения', () => {
    const target = makeTarget()
    const { rerender } = renderHook(({ t }) => useRemoteControl(t), { initialProps: { t: target } })
    const es = MockEventSource.instances[0]

    act(() => es.onopen?.(new Event('open')))
    fetchMock.mockClear()

    const ch2 = target.channels[1]
    rerender({ t: makeTarget({ channels: target.channels, current: ch2 }) })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    act(() => es.onerror?.(new Event('error')))
    fetchMock.mockClear()

    rerender({ t: makeTarget({ channels: target.channels, current: target.channels[0] }) })
    expect(fetchMock).not.toHaveBeenCalled()

    // повторное hello снова включает онлайн-режим
    act(() => es.emit('hello'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('шлёт состояние раз в 10 секунд и убирает за собой при размонтировании', () => {
    const { unmount } = renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]

    act(() => { vi.advanceTimersByTime(10_000) })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    unmount()
    expect(es.closed).toBe(true)
    expect(es.listeners.get('hello')?.size).toBe(0)
    expect(es.listeners.get('command')?.size).toBe(0)

    fetchMock.mockClear()
    act(() => { vi.advanceTimersByTime(20_000) })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('отложенный отчёт после размонтирования не отправляется', () => {
    const { unmount } = renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]

    act(() => es.emit('command', { data: JSON.stringify({ action: 'play' }) }))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    unmount()
    act(() => { vi.advanceTimersByTime(150) })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('не падает при недоступном сервере (fetch отклонён)', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
    renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]

    act(() => es.onopen?.(new Event('open')))
    await act(async () => { await Promise.resolve() })

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('молча выходит, если EventSource не удалось создать', () => {
    MockEventSource.throwOnConstruct = true

    expect(() => renderHook(() => useRemoteControl(makeTarget()))).not.toThrow()
    expect(MockEventSource.instances).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ничего не делает без EventSource в окружении', () => {
    vi.stubGlobal('EventSource', undefined)

    renderHook(() => useRemoteControl(makeTarget()))

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ничего не делает без настроек подключения', () => {
    m.loadControlConfig.mockReturnValue(null)

    renderHook(() => useRemoteControl(makeTarget()))

    expect(MockEventSource.instances).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useRemoteControl — переподключение SSE после HTTP-ошибки', () => {
  beforeEach(() => {
    m.getNativeBridge.mockReturnValue(null)
    m.loadControlConfig.mockReturnValue(config)
    vi.stubGlobal('EventSource', MockEventSource)
    vi.stubGlobal('fetch', fetchMock)
  })

  /** Сервер ответил HTTP-ошибкой: браузер закрывает соединение окончательно. */
  function httpError(es: MockEventSource) {
    es.readyState = MockEventSource.CLOSED
    act(() => es.onerror?.(new Event('error')))
  }

  it('переподключается через 2 секунды и снова отдаёт каталог и состояние', () => {
    renderHook(() => useRemoteControl(makeTarget()))
    const first = MockEventSource.instances[0]
    fetchMock.mockClear()

    httpError(first)
    expect(first.closed).toBe(true)
    expect(first.listeners.get('hello')?.size).toBe(0)
    expect(first.listeners.get('command')?.size).toBe(0)

    act(() => { vi.advanceTimersByTime(1999) })
    expect(MockEventSource.instances).toHaveLength(1)
    act(() => { vi.advanceTimersByTime(1) })
    expect(MockEventSource.instances).toHaveLength(2)
    const second = MockEventSource.instances[1]
    expect(second.url).toBe('https://control.example.com/events?token=tv-token')
    expect(second.listeners.get('command')?.size).toBe(1)
    expect(second.closed).toBe(false)

    act(() => second.onopen?.(new Event('open')))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(m.statePayload).toHaveBeenCalledTimes(1)
  })

  it('пока сервер недоступен, пауза растёт до минуты, а после успеха счётчик сбрасывается', () => {
    renderHook(() => useRemoteControl(makeTarget()))
    const instances = () => MockEventSource.instances.length

    httpError(MockEventSource.instances[0]) // 2 с
    act(() => { vi.advanceTimersByTime(2000) })
    expect(instances()).toBe(2)

    httpError(MockEventSource.instances[1]) // 5 с
    act(() => { vi.advanceTimersByTime(4999) })
    expect(instances()).toBe(2)
    act(() => { vi.advanceTimersByTime(1) })
    expect(instances()).toBe(3)

    httpError(MockEventSource.instances[2]) // 10 с
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(instances()).toBe(4)
    httpError(MockEventSource.instances[3]) // 30 с
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(instances()).toBe(5)
    httpError(MockEventSource.instances[4]) // 60 с — потолок
    act(() => { vi.advanceTimersByTime(59_999) })
    expect(instances()).toBe(5)
    act(() => { vi.advanceTimersByTime(1) })
    expect(instances()).toBe(6)

    // соединение открылось — следующая неудача снова начинает с короткой паузы
    act(() => MockEventSource.instances[5].onopen?.(new Event('open')))
    httpError(MockEventSource.instances[5])
    act(() => { vi.advanceTimersByTime(2000) })
    expect(instances()).toBe(7)
  })

  it('после обрыва сети не мешает браузеру переподключаться самому', () => {
    renderHook(() => useRemoteControl(makeTarget()))
    const es = MockEventSource.instances[0]
    expect(es.readyState).toBe(0)

    act(() => es.onerror?.(new Event('error')))
    act(() => { vi.advanceTimersByTime(120_000) })

    expect(MockEventSource.instances).toHaveLength(1)
    expect(es.closed).toBe(false)
    expect(m.nextReconnectDelay).not.toHaveBeenCalled()
    // онлайн-режим возвращается, когда браузер восстановил соединение
    fetchMock.mockClear()
    act(() => es.onopen?.(new Event('open')))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('не переподключается после размонтирования', () => {
    const { unmount } = renderHook(() => useRemoteControl(makeTarget()))
    httpError(MockEventSource.instances[0])
    unmount()
    act(() => { vi.advanceTimersByTime(120_000) })
    expect(MockEventSource.instances).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
