// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, Programme } from '../api'
import type { PlayerApi } from '../components/player/VideoPlayer'
import { TvPlayer } from './TvPlayer'
import { useFavorites } from '../store/favorites'
import { useLang } from '../i18n'
import { useTheme } from '../store/theme'
import { useTvMode } from './mode'

const mocks = vi.hoisted(() => {
  const ch1 = {
    id: 'ch1', number: 1, name: 'Первый', category: 'Общие', genre: '',
    hd: true, colorSeed: 'aaa', streamUrl: 'https://example.test/1.m3u8', source: 'real',
  }
  const ch2 = {
    id: 'ch2', number: 2, name: 'Второй', category: 'Общие', genre: '',
    hd: false, colorSeed: 'bbb', streamUrl: 'https://example.test/2.m3u8', source: 'mock',
  }
  const ch3 = {
    id: 'ch3', number: 12, name: 'Двенадцатый', category: 'Спорт', genre: '',
    hd: false, colorSeed: 'ccc', streamUrl: 'https://example.test/12.m3u8', source: 'real',
  }
  const chAdult = {
    id: 'chAdult', number: 99, name: 'Взрослый', category: 'Общие', genre: '',
    hd: false, colorSeed: 'ddd', streamUrl: 'https://example.test/99.m3u8', source: 'mock', adult: true,
  }
  return {
    ch1,
    ch2,
    ch3,
    chAdult,
    channels: [ch1, ch2, ch3, chAdult] as unknown[],
    state: {
      channel: ch1 as unknown,
      now: undefined as unknown,
      programmes: [] as unknown[],
      restOfDay: [] as unknown[],
      archiveDepth: undefined as unknown,
    },
    videoProps: null as null | Record<string, unknown>,
    api: null as null | PlayerApi,
    remoteTarget: null as null | Record<string, unknown>,
    timeshiftStart: null as number | null,
    epgByChannelDate: new Map<string, unknown>(),
    epgSettled: new Set<string>(),
    ensureEpg: vi.fn(),
    setChannel: vi.fn(),
    setTimeshift: vi.fn(),
  }
})

vi.mock('../hooks/useCurrentChannel', () => ({
  useCurrentChannel: () => mocks.state,
}))

vi.mock('../store/player', () => ({
  usePlayer: (selector: (s: unknown) => unknown) => selector({
    currentChannelId: 'ch1',
    timeshiftStart: mocks.timeshiftStart,
    setChannel: mocks.setChannel,
    setTimeshift: mocks.setTimeshift,
  }),
}))

vi.mock('../store/channels', () => ({
  useChannels: (selector: (s: unknown) => unknown) => selector({
    channels: mocks.channels,
    categories: ['Все', 'Общие', 'Спорт'],
    epgByChannelDate: mocks.epgByChannelDate,
    epgSettled: mocks.epgSettled,
    ensureEpg: mocks.ensureEpg,
  }),
  epgKeyFor: (id: string, d: Date) => `${id}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
}))

vi.mock('../remote/tvScreen', () => ({
  useRemoteScreen: (screen: Record<string, unknown>) => { mocks.remoteTarget = screen },
}))

vi.mock('../components/player/VideoPlayer', () => ({
  VideoPlayer: (props: { children?: (api: PlayerApi) => unknown }) => {
    mocks.videoProps = props as unknown as Record<string, unknown>
    return props.children && mocks.api ? props.children(mocks.api) : null
  },
}))

function makeApi(overrides: Partial<PlayerApi> = {}): PlayerApi {
  return {
    playing: false,
    muted: false,
    volume: 0.8,
    needUnmute: false,
    status: 'ready',
    live: true,
    lagSec: 0,
    archiveOn: false,
    archiveAvailable: true,
    archiveDepth: 3600,
    prog: undefined,
    progPos: 0,
    progLen: 0,
    togglePlay: vi.fn(),
    setMute: vi.fn(),
    setVolume: vi.fn(),
    unmute: vi.fn(),
    stepArchive: vi.fn(),
    seekTo: vi.fn(),
    goLive: vi.fn(),
    toggleFullscreen: vi.fn(),
    ...overrides,
  }
}

function makeProgramme(id: string, start: number, stop: number, title = `Передача ${id}`): Programme {
  return { id, channelId: 'ch1', title, genre: '', start, stop }
}

function keyDown(init: { key?: string; keyCode?: number; repeat?: boolean } = {}) {
  let event!: KeyboardEvent
  act(() => {
    event = new KeyboardEvent('keydown', {
      key: init.key,
      bubbles: true,
      cancelable: true,
      repeat: init.repeat,
    })
    if (init.keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: init.keyCode })
    window.dispatchEvent(event)
  })
  return event
}

function keyUp(init: { key?: string; keyCode?: number; repeat?: boolean; zalaRelease?: boolean } = {}) {
  let event!: KeyboardEvent
  act(() => {
    event = new KeyboardEvent('keyup', {
      key: init.key,
      bubbles: true,
      cancelable: true,
      repeat: init.repeat,
    })
    if (init.keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: init.keyCode })
    if (init.zalaRelease !== undefined) {
      Object.defineProperty(event, 'zalaRelease', { value: init.zalaRelease })
    }
    window.dispatchEvent(event)
  })
  return event
}

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
}

function openControls() {
  keyDown({ key: 'Enter' })
  expect(document.querySelector('[data-action="play"]')).toBeTruthy()
}

function openMenu() {
  openControls()
  const menuButton = document.querySelector('[data-action="menu"]') as HTMLButtonElement
  expect(menuButton).toBeTruthy()
  fireEvent.click(menuButton)
  expect(screen.getByRole('menu')).toBeTruthy()
}

function openMenuAction(downCount: number) {
  openMenu()
  for (let i = 0; i < downCount; i++) keyDown({ key: 'ArrowDown' })
  keyDown({ key: 'Enter' })
}

function installNativeBridge(extra: Record<string, unknown> = {}) {
  const bridge: Record<string, ReturnType<typeof vi.fn>> = {
    setPairingCode: vi.fn(),
    clearPairingCode: vi.fn(),
    isPaired: vi.fn(() => false),
    reportState: vi.fn(),
    reportCatalog: vi.fn(),
    ...(extra as Record<string, ReturnType<typeof vi.fn>>),
  }
  ;(window as unknown as { ZalaNative?: unknown }).ZalaNative = bridge
  return bridge
}

describe('TvPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0))
    localStorage.clear()
    vi.clearAllMocks()
    mocks.channels = [mocks.ch1, mocks.ch2, mocks.ch3, mocks.chAdult]
    mocks.state = {
      channel: mocks.ch1,
      now: undefined,
      programmes: [],
      restOfDay: [],
      archiveDepth: undefined,
    }
    mocks.videoProps = null
    mocks.api = makeApi()
    mocks.remoteTarget = null
    mocks.timeshiftStart = null
    mocks.epgByChannelDate.clear()
    mocks.epgSettled.clear()
    mocks.ensureEpg.mockReset()
    mocks.setChannel.mockReset()
    mocks.setTimeshift.mockReset()
    useFavorites.setState({ ids: [] })
    useLang.setState({ lang: 'ru' })
    useTheme.setState({ dark: true })
    useTvMode.setState({ mode: 'auto' })
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
  })

  it('показывает загрузку, пока нет текущего канала', () => {
    mocks.state.channel = undefined
    const { container } = render(<TvPlayer />)
    expect(container.textContent).toContain('Загрузка каналов…')
    expect(mocks.videoProps).toBeNull()
  })

  it('передаёт VideoPlayer поток, программу и глубину архива', () => {
    const now = makeProgramme('now', Date.now() - 60_000, Date.now() + 60_000, 'Новости')
    mocks.state.now = now
    mocks.state.archiveDepth = 7200
    mocks.state.programmes = [now]
    render(<TvPlayer />)

    expect(mocks.videoProps).toMatchObject({
      src: 'https://example.test/1.m3u8',
      title: 'Первый',
      forceLive: true,
      archiveSeconds: 7200,
      programmes: [now],
      tv: true,
    })
    expect(String(mocks.videoProps?.subtitle)).toContain('Новости')
    cleanup()

    mocks.state.channel = mocks.ch2
    mocks.state.now = undefined
    mocks.state.archiveDepth = undefined
    render(<TvPlayer />)
    expect(mocks.videoProps).toMatchObject({
      src: 'https://example.test/2.m3u8',
      title: 'Второй',
      forceLive: false,
      archiveSeconds: undefined,
      tv: true,
    })
    expect(mocks.videoProps?.subtitle).toBeUndefined()
  })

  it('показывает плашку канала по нажатию стрелки, таймлайн передачи и скрывает её через 5 с', () => {
    const now = makeProgramme('now', Date.now() - 60_000, Date.now() + 60_000, 'Новости')
    mocks.state.now = now
    mocks.api = makeApi({ prog: now, progPos: 60, lagSec: 30, archiveDepth: 3600 })
    const { container } = render(<TvPlayer />)

    expect(container.textContent).not.toContain('Первый')
    keyDown({ key: 'ArrowLeft' })
    expect(mocks.api?.stepArchive).toHaveBeenCalledWith(-60)
    expect(screen.getByText('Первый')).toBeTruthy()
    expect(screen.getByText('Новости')).toBeTruthy()
    // таймлайн в нижней плашке
    expect(container.textContent).toContain('11:59')
    expect(container.textContent).toContain('12:01')
    expect(container.textContent).toContain('↑↓ — переключить канал')

    advance(4499)
    const card = container.querySelector('.transition-opacity') as HTMLElement
    expect(card.className).toContain('opacity-100')
    advance(1)
    expect(card.className).toContain('opacity-0')
    advance(500)
    expect(screen.queryByText('Первый')).toBeNull()
    expect(container.textContent).not.toContain('↑↓ — переключить канал')
  })

  it('по стрелкам ←→ перематывает архив, а на автоповторе повторяет только их', () => {
    render(<TvPlayer />)

    keyDown({ key: 'ArrowRight' })
    expect(mocks.api?.stepArchive).toHaveBeenCalledWith(60)
    keyDown({ key: 'ArrowRight', repeat: true })
    expect(mocks.api?.stepArchive).toHaveBeenCalledTimes(2)
    keyDown({ key: 'ArrowLeft' })
    expect(mocks.api?.stepArchive).toHaveBeenLastCalledWith(-60)

    // Enter на автоповторе не открывает панель
    keyDown({ key: 'Enter', repeat: true })
    expect(document.querySelector('[data-action="play"]')).toBeNull()
    keyDown({ key: 'Enter' })
    expect(document.querySelector('[data-action="play"]')).toBeTruthy()
  })

  it('на канале без архива ←→ не меняют поток и не показывают плашку', () => {
    mocks.api = makeApi({ archiveAvailable: false })
    const { container } = render(<TvPlayer />)

    const left = keyDown({ key: 'ArrowLeft' })
    expect(left.defaultPrevented).toBe(true)
    keyDown({ key: 'ArrowRight', repeat: true })
    keyDown({ key: 'ArrowLeft' })
    expect(mocks.api?.stepArchive).not.toHaveBeenCalled()
    // перемотки не было — плашка канала не появляется
    expect(screen.queryByText('Первый')).toBeNull()
    expect(container.textContent).not.toContain('↑↓ — переключить канал')
  })

  it('сменой канала сбрасывает панель и показывает плашку нового канала', () => {
    mocks.state.now = makeProgramme('now', Date.now() - 60_000, Date.now() + 60_000, 'Передача')
    const { rerender } = render(<TvPlayer />)
    keyDown({ key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()

    mocks.state.channel = mocks.ch2
    rerender(<TvPlayer />)
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()
    expect(screen.getByText('Второй')).toBeTruthy()
  })

  it('переключает панели hint и закрывает их кнопкой «назад»', () => {
    mocks.state.restOfDay = [makeProgramme('p1', Date.now(), Date.now() + 60_000)]
    const { container } = render(<TvPlayer />)

    // none -> controls
    openControls()
    expect(container.textContent).toContain('←→ — кнопки')
    keyDown({ key: 'Escape' })
    expect(document.querySelector('[data-action="play"]')).toBeNull()

    // none -> channels
    keyDown({ key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    expect(container.textContent).toContain('← — категории')
    keyDown({ key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()

    // none -> controls -> programme
    openControls()
    fireEvent.click(document.querySelector('[data-action="programme"]') as HTMLButtonElement)
    expect(screen.getByRole('dialog', { name: 'Программа канала' })).toBeTruthy()
    expect(container.textContent).toContain('↑↓ — передача')
    keyDown({ key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()

    // none -> controls -> menu
    openMenu()
    expect(container.textContent).toContain('↑↓ — пункт')
    keyDown({ key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('управляет панелью управления: ←→ и OK, а ↑↓ переключает канал и закрывает панель', () => {
    render(<TvPlayer />)
    openControls()

    fireEvent.click(document.querySelector('[data-action="play"]') as HTMLButtonElement)
    expect(mocks.api?.togglePlay).toHaveBeenCalledTimes(1)

    // ←→ двигают фокус внутри панели, не переключая канал
    keyDown({ key: 'ArrowRight' })
    keyDown({ key: 'ArrowLeft' })
    expect(mocks.setChannel).not.toHaveBeenCalled()
    expect(document.querySelector('[data-action="play"]')).toBeTruthy()

    // ↑ на панели управления не обработан панелью: канал переключается, панель закрывается
    keyDown({ key: 'ArrowUp' })
    expect(mocks.setChannel).toHaveBeenCalledWith('ch3', null, true)
    expect(document.querySelector('[data-action="play"]')).toBeNull()
    expect(screen.getByText('Первый')).toBeTruthy()
  })

  it('выбирает канал в списке и в программе, применяя timeshift', () => {
    const p1 = makeProgramme('p1', Date.now() - 60_000, Date.now(), 'Прошлая')
    const p2 = makeProgramme('p2', Date.now(), Date.now() + 60_000, 'Текущая')
    mocks.state.restOfDay = [p1, p2]
    render(<TvPlayer />)

    // Список каналов: ↑↓ ходят по строкам, OK выбирает
    keyDown({ key: 'Escape' })
    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).not.toHaveBeenCalled()
    keyDown({ key: 'Enter' })
    expect(mocks.setChannel).toHaveBeenCalledWith('ch2', null, true)
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()

    // Программа: ↑↓ выбор передачи, OK — смотреть с начала
    openControls()
    fireEvent.click(document.querySelector('[data-action="programme"]') as HTMLButtonElement)
    keyDown({ key: 'ArrowDown' })
    keyDown({ key: 'Enter' })
    expect(mocks.setTimeshift).toHaveBeenCalledWith(p2.start)
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
  })

  it('передаёт в VideoPlayer точку старта архива и сбрасывает её при возврате в эфир', () => {
    mocks.timeshiftStart = Date.now() - 60_000
    render(<TvPlayer />)
    expect(mocks.videoProps?.startAt).toBe(mocks.timeshiftStart)
    const onLive = mocks.videoProps?.onLive as () => void
    act(() => { onLive() })
    expect(mocks.setTimeshift).toHaveBeenCalledWith(null)
  })

  it('по → из списка каналов открывает программы канала и включает запись с её начала', () => {
    const now = Date.now()
    const today = new Date(now)
    today.setHours(0, 0, 0, 0)
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    const archive = makeProgramme('arch', now - 3 * 3_600_000, now - 2 * 3_600_000, 'Архивная')
    const todayKey = `ch1|${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`
    const prevKey = `ch1|${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`
    mocks.epgByChannelDate.set(todayKey, {
      channelId: 'ch1', dateStart: today.getTime(), programmes: [archive],
    })
    mocks.epgByChannelDate.set(prevKey, {
      channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [],
    })
    mocks.epgSettled.add(todayKey)
    mocks.epgSettled.add(prevKey)

    const { container } = render(<TvPlayer />)
    keyDown({ key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    expect(container.textContent).toContain('→ — программы')

    keyDown({ key: 'ArrowRight' })
    expect(screen.getByRole('dialog', { name: 'Программа канала' })).toBeTruthy()
    expect(container.textContent).toContain('↑↓ — передача')
    expect(container.textContent).toContain('Архивная')

    keyDown({ key: 'Enter' })
    expect(mocks.setChannel).toHaveBeenCalledWith('ch1', archive.start, true)
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
  })

  it('при повторном открытии программ выделяет передачу, которую сейчас смотрят из архива', () => {
    const now = Date.now()
    const today = new Date(now)
    today.setHours(0, 0, 0, 0)
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    const live = makeProgramme('live', now - 30 * 60_000, now + 30 * 60_000, 'Эфир')
    const archive = makeProgramme('arch', now - 3 * 3_600_000, now - 2 * 3_600_000, 'Архивная')
    const todayKey = `ch1|${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`
    const prevKey = `ch1|${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`
    mocks.epgByChannelDate.set(todayKey, {
      channelId: 'ch1', dateStart: today.getTime(), programmes: [archive, live],
    })
    mocks.epgByChannelDate.set(prevKey, {
      channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [],
    })
    mocks.epgSettled.add(todayKey)
    mocks.epgSettled.add(prevKey)
    mocks.api = makeApi({ prog: archive, lagSec: 3600, archiveOn: true })

    const { container } = render(<TvPlayer />)
    keyDown({ key: 'Escape' })
    keyDown({ key: 'ArrowRight' })

    expect(container.querySelector('[data-programme="arch"]')!.className).toContain('ring-1')
    expect(container.querySelector('[data-programme="live"]')!.className).not.toContain('ring-1')
  })

  it('не сбрасывает курсор в списке каналов при ререндере плеера', () => {
    const { rerender } = render(<TvPlayer />)
    keyDown({ key: 'Escape' })
    keyDown({ key: 'ArrowDown' })
    expect(document.querySelector('[data-row="ch2"]')!.className).toContain('ring-1')

    // таймер, загрузка EPG или другое обновление состояния перерисовывает TvPlayer
    rerender(<TvPlayer />)
    expect(document.querySelector('[data-row="ch2"]')!.className).toContain('ring-1')
    expect(document.querySelector('[data-row="ch1"]')!.className).not.toContain('ring-1')

    // OK выбирает именно подсвеченную строку, а не текущий канал
    keyDown({ key: 'Enter' })
    expect(mocks.setChannel).toHaveBeenCalledWith('ch2', null, true)
  })

  it('переключает каналы стрелками ↑↓, в том числе автоповтором удержания', () => {
    render(<TvPlayer />)

    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).toHaveBeenCalledTimes(1)
    expect(mocks.setChannel).toHaveBeenLastCalledWith('ch2', null, true)

    // Удержание: первый repeat запускает шаг и таймер, дальше repeat — сердцебиение
    advance(100)
    keyDown({ key: 'ArrowDown', repeat: true })
    expect(mocks.setChannel).toHaveBeenCalledTimes(2)
    advance(100)
    keyDown({ key: 'ArrowDown', repeat: true })
    advance(100)
    keyDown({ key: 'ArrowDown', repeat: true })
    advance(20)
    expect(mocks.setChannel).toHaveBeenCalledTimes(3)
    // канал в моке не меняется, поэтому каждый шаг от первого идёт на второй
    expect(mocks.setChannel).toHaveBeenLastCalledWith('ch2', null, true)

    // Настоящий keyup останавливает удержание
    keyUp({ key: 'ArrowDown', zalaRelease: true })
    advance(1000)
    expect(mocks.setChannel).toHaveBeenCalledTimes(3)

    // ↑ — в обратную сторону
    keyDown({ key: 'ArrowUp' })
    expect(mocks.setChannel).toHaveBeenLastCalledWith('ch3', null, true)
    keyUp({ key: 'ArrowUp', zalaRelease: true })
    advance(1000)
  })

  it('игнорирует синтетический keyup старого APK и останавливается при отпускании', () => {
    render(<TvPlayer />)
    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).toHaveBeenCalledTimes(1)
    keyUp({ key: 'ArrowDown' })
    expect(mocks.setChannel).toHaveBeenCalledTimes(1)
    advance(500)
    keyDown({ key: 'ArrowDown', repeat: true })
    expect(mocks.setChannel).toHaveBeenCalledTimes(2)
    keyUp({ key: 'ArrowDown', zalaRelease: true })
    advance(1000)
    expect(mocks.setChannel).toHaveBeenCalledTimes(2)
  })

  it('не переключает канал, если каналов меньше двух, и корректно ищет неизвестный текущий', () => {
    mocks.channels = [mocks.ch1]
    render(<TvPlayer />)
    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).not.toHaveBeenCalled()
    cleanup()

    mocks.channels = [mocks.ch1, mocks.ch2, mocks.ch3, mocks.chAdult]
    mocks.state.channel = { ...mocks.ch1, id: 'unknown' }
    render(<TvPlayer />)
    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).toHaveBeenCalledWith('ch2', null, true)
  })

  it('набирает номер канала цифрами, ждёт завершения ввода и сбрасывает по «назад»', () => {
    const { container } = render(<TvPlayer />)
    const overlay = () => container.querySelector('div[class*="text-[2.2em]"]')?.textContent ?? ''

    keyDown({ key: '1' })
    expect(overlay()).toBe('1')
    advance(1199)
    expect(mocks.setChannel).not.toHaveBeenCalled()
    advance(1)
    expect(mocks.setChannel).toHaveBeenCalledWith('ch1', null, true)
    expect(overlay()).toBe('')

    // Двузначный номер: таймер перезапускается
    keyDown({ key: '1' })
    advance(500)
    keyDown({ key: '2' })
    expect(overlay()).toBe('12')
    advance(1200)
    expect(mocks.setChannel).toHaveBeenLastCalledWith('ch3', null, true)

    // Трёхзначный номер применяется сразу
    mocks.setChannel.mockClear()
    keyDown({ key: '1' })
    keyDown({ key: '2' })
    keyDown({ key: '3' })
    expect(mocks.setChannel).not.toHaveBeenCalled()
    expect(overlay()).toBe('')
    advance(2000)
    expect(mocks.setChannel).not.toHaveBeenCalled()

    // Повтор цифры игнорируется
    keyDown({ key: '2', repeat: true })
    expect(overlay()).toBe('')
    keyDown({ key: '2' })
    expect(overlay()).toBe('2')
    advance(1200)
    expect(mocks.setChannel).toHaveBeenCalledWith('ch2', null, true)

    // «Назад» отменяет набор, а не открывает список
    mocks.setChannel.mockClear()
    keyDown({ key: '3' })
    expect(overlay()).toBe('3')
    keyDown({ key: 'Escape' })
    expect(overlay()).toBe('')
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()
    advance(2000)
    expect(mocks.setChannel).not.toHaveBeenCalled()

    // Цифра по keyCode (браузеры ТВ могут не отдавать key)
    keyDown({ key: 'Unidentified', keyCode: 49 })
    expect(overlay()).toBe('1')
    advance(1200)
    expect(mocks.setChannel).toHaveBeenCalledWith('ch1', null, true)
  })

  it('отменяет таймер ввода цифр при размонтировании', () => {
    const { container, unmount } = render(<TvPlayer />)
    keyDown({ key: '1' })
    expect(container.textContent).toContain('1')
    unmount()
    advance(2000)
    expect(mocks.setChannel).not.toHaveBeenCalled()
  })

  it('регистрирует экран плеера для удалённого управления: обработчики те же, что у пульта', () => {
    render(<TvPlayer />)
    const screen = mocks.remoteTarget as {
      selectChannel(c: Channel): void
      stepChannel(d: 1 | -1): void
      getApi(): PlayerApi | null
      back(): void
    }
    expect(screen.getApi()).toBe(mocks.api)

    screen.selectChannel(mocks.ch2 as unknown as Channel)
    expect(mocks.setChannel).toHaveBeenCalledWith('ch2', null, true)

    screen.stepChannel(-1)
    expect(mocks.setChannel).toHaveBeenLastCalledWith('ch3', null, true)
  })

  it('«назад» из удалённого управления идёт тем же разбором, что и кнопка пульта', () => {
    const remoteBack = () => {
      const back = (mocks.remoteTarget as { back(): void }).back
      act(() => back())
    }
    render(<TvPlayer />)

    // на чистом видео — список каналов, в панели — закрыть панель
    remoteBack()
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    remoteBack()
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()

    // набор номера «назад» отменяет, а не открывает список
    keyDown({ key: '3' })
    expect(screen.getByText('3')).toBeTruthy()
    remoteBack()
    expect(screen.queryByText('3')).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Список каналов' })).toBeNull()
    expect(mocks.setChannel).not.toHaveBeenCalled()
  })

  it('в меню работает навигация, смена языка и темы', () => {
    render(<TvPlayer />)
    openMenu()

    keyDown({ key: 'ArrowUp' }) // с первого пункта — на последний
    keyDown({ key: 'ArrowDown' }) // и обратно на первый
    expect(screen.getByRole('menuitem', { name: 'Программа' })).toBeTruthy()

    keyDown({ key: 'ArrowDown' })
    keyDown({ key: 'Enter' })
    expect(useLang.getState().lang).toBe('en')
    expect(screen.getByRole('menuitem', { name: /Language: EN/ })).toBeTruthy()

    keyDown({ key: 'ArrowDown' })
    keyDown({ key: 'Enter' })
    expect(useTheme.getState().dark).toBe(false)
    expect(screen.getByRole('menuitem', { name: /Theme: light/ })).toBeTruthy()
  })

  it('переключает полный экран из меню и показывает галочку', () => {
    const requestFullscreen = vi.fn(() => Promise.resolve())
    document.documentElement.requestFullscreen = requestFullscreen
    const exitFullscreen = vi.fn(() => Promise.resolve())
    document.exitFullscreen = exitFullscreen
    render(<TvPlayer />)

    // пункт Fullscreen — четвёртый
    openMenuAction(3)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)

    // после переоткрытия меню видим отметку полного экрана
    keyDown({ key: 'Escape' })
    openMenu()
    expect(screen.getByRole('menuitem', { name: 'Полный экран ✓' })).toBeTruthy()
    for (let i = 0; i < 3; i++) keyDown({ key: 'ArrowDown' })
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement })
    keyDown({ key: 'Enter' })
    expect(exitFullscreen).toHaveBeenCalledTimes(1)
  })

  it('не падает, если браузер запрещает полноэкранный режим', () => {
    document.documentElement.requestFullscreen = vi.fn(() => Promise.reject(new Error('denied')))
    render(<TvPlayer />)
    openMenuAction(3)
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
  })

  it('открывает и закрывает сопряжение, перехватывая все клавиши', () => {
    render(<TvPlayer />)
    openMenuAction(4)
    expect(screen.getByRole('dialog', { name: 'Сопряжение с Home Assistant' })).toBeTruthy()
    expect(screen.getByText(/В браузере используйте ссылку с токеном/)).toBeTruthy()

    // внутри окна стрелки/повторы не доходят до навигации
    keyDown({ key: 'ArrowDown' })
    expect(mocks.setChannel).not.toHaveBeenCalled()
    keyDown({ key: 'Enter', repeat: true })
    expect(screen.getByRole('dialog', { name: 'Сопряжение с Home Assistant' })).toBeTruthy()

    keyDown({ key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'Сопряжение с Home Assistant' })).toBeNull()
  })

  it('в нативном приложении показывает код сопряжения и состояние подключения', () => {
    const bridge = installNativeBridge({ isPaired: vi.fn(() => true) })
    render(<TvPlayer />)
    openMenuAction(4)

    expect(bridge.setPairingCode).toHaveBeenCalledWith(expect.stringMatching(/^\d{6}$/))
    expect(screen.getByText('Подключено ✓')).toBeTruthy()
    const closeButton = screen.getByRole('button', { name: 'OK или «назад» — закрыть' })
    fireEvent.click(closeButton)
    expect(screen.queryByRole('dialog', { name: 'Сопряжение с Home Assistant' })).toBeNull()
    expect(bridge.clearPairingCode).toHaveBeenCalled()
  })

  it('открывает и закрывает окно обновления', () => {
    render(<TvPlayer />)
    openMenuAction(5)
    expect(screen.getByRole('dialog', { name: 'Обновление приложения' })).toBeTruthy()
    expect(screen.getByText(/Обновление APK доступно/)).toBeTruthy()

    // Закрытие кнопкой
    fireEvent.click(screen.getByRole('button', { name: 'OK или «назад» — закрыть' }))
    expect(screen.queryByRole('dialog', { name: 'Обновление приложения' })).toBeNull()

    // Повторное открытие: OK на автоповторе не закрывает, обычный OK закрывает
    openMenuAction(5)
    keyDown({ key: 'Enter', repeat: true })
    expect(screen.getByRole('dialog', { name: 'Обновление приложения' })).toBeTruthy()
    keyDown({ key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'Обновление приложения' })).toBeNull()
  })

  it('в нативном приложении по OK запускает установку доступного обновления', () => {
    const bridge = installNativeBridge({
      exitApp: vi.fn(),
      getVersionInfo: vi.fn(() => JSON.stringify({ versionCode: 1, versionName: '1.0' })),
      checkUpdate: vi.fn(),
      installUpdate: vi.fn(),
    })
    render(<TvPlayer />)
    openMenuAction(5)
    expect(bridge.checkUpdate).toHaveBeenCalled()

    const report = (window as unknown as { __zalaUpdateStatus?: (s: unknown) => void }).__zalaUpdateStatus
    expect(report).toBeTypeOf('function')
    act(() => {
      report?.({
        state: 'available',
        downloadUrl: 'https://example.test/app.apk',
        current: { versionCode: 1, versionName: '1.0' },
        latest: { versionCode: 2, versionName: '2.0' },
      })
    })
    expect(screen.getByText('Доступно обновление: 2.0')).toBeTruthy()

    keyDown({ key: 'Enter' })
    expect(bridge.installUpdate).toHaveBeenCalledWith('https://example.test/app.apk')
    expect(screen.getByText(/Загрузка обновления/)).toBeTruthy()
    // после запуска установки повторный OK просто закрывает окно
    keyDown({ key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'Обновление приложения' })).toBeNull()
  })

  it('закрывает окно обновления по «назад»', () => {
    render(<TvPlayer />)
    openMenuAction(5)
    keyDown({ key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Обновление приложения' })).toBeNull()
  })

  it('без нативного моста в меню нет пункта закрытия приложения', () => {
    render(<TvPlayer />)
    openMenu()
    expect(screen.queryByRole('menuitem', { name: 'Закрыть приложение' })).toBeNull()
  })

  it('подтверждение выхода: отмена по умолчанию, переключение ←→ и выход по OK', () => {
    const bridge = installNativeBridge({ exitApp: vi.fn() })
    render(<TvPlayer />)

    const openExit = () => openMenuAction(7)
    openExit()
    expect(screen.getByRole('dialog', { name: 'Закрыть приложение?' })).toBeTruthy()
    expect(screen.getByText('Трансляция остановится.', { exact: false })).toBeTruthy()

    // OK на «Отмена» закрывает, не закрывая приложение
    keyDown({ key: 'Enter', repeat: true })
    expect(screen.getByRole('dialog', { name: 'Закрыть приложение?' })).toBeTruthy()
    keyDown({ key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'Закрыть приложение?' })).toBeNull()
    expect(bridge.exitApp).not.toHaveBeenCalled()

    // ←→ переключают выбор, «назад» отменяет
    openExit()
    keyDown({ key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'Закрыть' }).className).toContain('bg-ink-1')
    keyDown({ key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: 'Отмена' }).className).toContain('bg-ink-1')
    keyDown({ key: 'ArrowRight' })
    keyDown({ key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Закрыть приложение?' })).toBeNull()
    expect(bridge.exitApp).not.toHaveBeenCalled()

    // Переключились на «Закрыть» и подтвердили OK
    openExit()
    keyDown({ key: 'ArrowRight' })
    keyDown({ key: 'Enter' })
    expect(bridge.exitApp).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Закрыть приложение?' })).toBeNull()
  })

  it('подтверждение выхода: кнопки мыши и клавиша playpause', () => {
    const bridge = installNativeBridge({ exitApp: vi.fn() })
    render(<TvPlayer />)

    openMenuAction(7)
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog', { name: 'Закрыть приложение?' })).toBeNull()
    expect(bridge.exitApp).not.toHaveBeenCalled()

    openMenuAction(7)
    keyDown({ key: 'ArrowRight' })
    keyDown({ key: ' ' })
    expect(bridge.exitApp).toHaveBeenCalledTimes(1)

    openMenuAction(7)
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(bridge.exitApp).toHaveBeenCalledTimes(2)
  })

  it('не обрабатывает незнакомые клавиши и не снимает панель по Auto-repeat', () => {
    render(<TvPlayer />)
    keyDown({ key: 'x' })
    keyDown({ key: 'Unidentified', keyCode: 99999 })
    keyDown({ key: 'Enter' })
    expect(document.querySelector('[data-action="play"]')).toBeTruthy()

    // в панели остальные клавиши на автоповторе не повторяются
    keyDown({ key: 'Escape', repeat: true })
    expect(document.querySelector('[data-action="play"]')).toBeTruthy()
    keyDown({ key: 'Escape' })
    expect(document.querySelector('[data-action="play"]')).toBeNull()
  })
})
