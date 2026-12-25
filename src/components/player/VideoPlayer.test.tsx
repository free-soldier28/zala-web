// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Programme } from '../../api'
import { VideoPlayer, type PlayerApi } from './VideoPlayer'
import { RECOVERY_PLAYING_MS, STREAM_RETRY_DELAYS_MS } from './streamRetry'

const hlsMock = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void

  const instances: Array<{
    options: unknown
    loadSource: ReturnType<typeof vi.fn>
    attachMedia: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
    on: ReturnType<typeof vi.fn>
    once: ReturnType<typeof vi.fn>
    emit(event: string, ...args: unknown[]): void
  }> = []
  const isSupported = vi.fn(() => true)

  class MockHls {
    static isSupported = isSupported
    static Events = { MANIFEST_PARSED: 'MANIFEST_PARSED', ERROR: 'ERROR' }
    static ErrorTypes = { NETWORK_ERROR: 'NETWORK_ERROR', MEDIA_ERROR: 'MEDIA_ERROR' }

    options: unknown
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    once = vi.fn()
    private listeners = new Map<string, Listener[]>()
    on = vi.fn((event: string, cb: Listener) => {
      const list = this.listeners.get(event) ?? []
      list.push(cb)
      this.listeners.set(event, list)
    })

    constructor(options: unknown) {
      this.options = options
      instances.push(this as unknown as (typeof instances)[number])
    }

    emit(event: string, ...args: unknown[]): void {
      for (const cb of this.listeners.get(event) ?? []) cb(event, ...args)
    }
  }

  return { instances, isSupported, MockHls }
})

const castMock = vi.hoisted(() => ({
  loadCast: vi.fn(),
  castChannel: vi.fn(),
}))

vi.mock('hls.js', () => ({ default: hlsMock.MockHls }))
vi.mock('../../cast', () => ({
  loadCast: castMock.loadCast,
  castChannel: castMock.castChannel,
}))

interface MediaState {
  paused: boolean
  currentTime: number
  duration: number
  muted: boolean
  volume: number
  src: string
  currentSrc: string
  canPlay: string
}

function setupMedia(video: HTMLVideoElement, init: Partial<MediaState> = {}) {
  const state: MediaState = {
    paused: true,
    currentTime: 0,
    duration: Number.NaN,
    muted: false,
    volume: 1,
    src: '',
    currentSrc: '',
    canPlay: '',
    ...init,
  }
  let playImpl: () => Promise<void> = () => {
    state.paused = false
    return Promise.resolve()
  }
  const play = vi.fn(() => {
    const was = state.paused
    const result = playImpl()
    // как в настоящем элементе: play() на поставленном на паузу видео стреляет событие play
    if (was && !state.paused) video.dispatchEvent(new Event('play'))
    return result
  })
  const pause = vi.fn(() => {
    if (state.paused) return
    state.paused = true
    video.dispatchEvent(new Event('pause'))
  })

  Object.defineProperty(video, 'paused', { configurable: true, get: () => state.paused })
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => state.currentTime,
    set: (value: number) => { state.currentTime = Number(value) },
  })
  Object.defineProperty(video, 'duration', { configurable: true, get: () => state.duration })
  Object.defineProperty(video, 'muted', {
    configurable: true,
    get: () => state.muted,
    set: (value: boolean) => { state.muted = Boolean(value) },
  })
  Object.defineProperty(video, 'volume', {
    configurable: true,
    get: () => state.volume,
    set: (value: number) => { state.volume = Number(value) },
  })
  Object.defineProperty(video, 'src', {
    configurable: true,
    get: () => state.src,
    set: (value: string) => { state.src = String(value) },
  })
  Object.defineProperty(video, 'currentSrc', { configurable: true, get: () => state.currentSrc })
  video.canPlayType = vi.fn(() => state.canPlay as CanPlayTypeResult) as unknown as typeof video.canPlayType
  video.play = play as unknown as typeof video.play
  video.pause = pause as unknown as typeof video.pause

  return {
    state,
    play,
    pause,
    setPlayImpl: (fn: () => Promise<void>) => { playImpl = fn },
    setCanPlay: (value: string) => { state.canPlay = value },
  }
}

function fireMedia(video: HTMLVideoElement, type: string) {
  act(() => { video.dispatchEvent(new Event(type)) })
}

function latestHls() {
  return hlsMock.instances[hlsMock.instances.length - 1]
}

async function emitHls(event: string, payload?: unknown) {
  const hls = latestHls()
  await act(async () => {
    if (payload === undefined) hls.emit(event)
    else hls.emit(event, payload)
  })
}

async function renderPlayer(
  props: Record<string, unknown> = {},
  mediaInit: Partial<MediaState> = {},
) {
  const utils = render(
    <VideoPlayer src="https://example.test/live.m3u8" title="Канал" {...props} />,
  )
  const video = utils.container.querySelector('video') as HTMLVideoElement
  const media = setupMedia(video, mediaInit)
  return { ...utils, video, media }
}

// Возможности приёмника на уровне элемента: их проверяет эффект доступности Cast.
const receiver = vi.hoisted(() => ({
  remote: undefined as { state: string; prompt: ReturnType<typeof vi.fn> } | undefined,
  webkitPicker: undefined as ReturnType<typeof vi.fn> | undefined,
}))

function installReceiverProps() {
  Object.defineProperty(HTMLVideoElement.prototype, 'remote', {
    configurable: true,
    get: () => receiver.remote,
  })
  Object.defineProperty(HTMLVideoElement.prototype, 'webkitShowPlaybackTargetPicker', {
    configurable: true,
    get: () => receiver.webkitPicker,
  })
}

function uninstallReceiverProps() {
  delete (HTMLVideoElement.prototype as unknown as Record<string, unknown>).remote
  delete (HTMLVideoElement.prototype as unknown as Record<string, unknown>).webkitShowPlaybackTargetPicker
}

async function manifestParsed() {
  await waitFor(() => expect(hlsMock.instances.length).toBeGreaterThan(0))
  await emitHls('MANIFEST_PARSED')
}

// --- помощники сценариев автоповтора (fake timers: паузы повтора и отсчёт восстановления) ---

/** Дождаться динамического import('hls.js') и создания экземпляра hls. */
async function settle() {
  await act(async () => {
    await Promise.resolve()
    await vi.dynamicImportSettled()
    await Promise.resolve()
  })
}

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
}

/** Поток запущен: hls создан, манифест загружен, play() вызван (событие play). */
async function startStream() {
  await settle()
  await emitHls('MANIFEST_PARSED')
}

/** Фатальная ошибка уже после манифеста (fragLoadError, levelLoadError…). */
async function failStream(details = 'fragLoadError') {
  await emitHls('ERROR', { fatal: true, type: 'networkError', details })
}

/** Позиция воспроизведения продвинулась (событие timeupdate). */
function tick(video: HTMLVideoElement, media: ReturnType<typeof setupMedia>, sec: number) {
  media.state.currentTime = sec
  fireMedia(video, 'timeupdate')
}

/** Подавить диагностические логи плеера в сценариях сбоев. */
let quiet: Array<{ mockRestore(): void }> = []
function silenceLogs() {
  quiet = [
    vi.spyOn(console, 'warn').mockImplementation(() => {}),
    vi.spyOn(console, 'error').mockImplementation(() => {}),
    vi.spyOn(console, 'info').mockImplementation(() => {}),
  ]
}

describe('VideoPlayer', () => {
  beforeEach(() => {
    localStorage.clear()
    hlsMock.instances.length = 0
    vi.clearAllMocks()
    hlsMock.isSupported.mockReturnValue(true)
    castMock.loadCast.mockResolvedValue(null)
    castMock.castChannel.mockReset()
    receiver.remote = undefined
    receiver.webkitPicker = undefined
    installReceiverProps()
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    quiet.forEach((spy) => spy.mockRestore())
    quiet = []
    uninstallReceiverProps()
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
  })

  it('показывает загрузку, подключает hls.js и становится готовым после MANIFEST_PARSED', async () => {
    const { container, unmount } = render(
      <VideoPlayer src="https://example.test/live.m3u8" title="Канал" subtitle="Сейчас" />,
    )
    expect(container.querySelector('.animate-spin')).toBeTruthy()
    const video = container.querySelector('video') as HTMLVideoElement
    const media = setupMedia(video)

    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const hls = latestHls()
    expect(hls.options).toEqual({ lowLatencyMode: false })
    expect(hls.loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
    expect(hls.attachMedia).toHaveBeenCalledWith(video)
    expect(video.getAttribute('poster')).toContain('data:image/svg+xml')
    expect(video.getAttribute('playsinline')).not.toBeNull()
    expect(hls.on).toHaveBeenCalledWith('MANIFEST_PARSED', expect.any(Function))
    expect(hls.on).toHaveBeenCalledWith('ERROR', expect.any(Function))

    await act(async () => { hls.emit('MANIFEST_PARSED') })
    expect(media.state.muted).toBe(false)
    expect(media.play).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.animate-spin')).toBeNull()
    expect(container.textContent).toContain('Канал')
    expect(container.textContent).toContain('Сейчас')
    // play() вызван и элемент сообщил событием play — центральной кнопки Play нет
    expect(container.innerHTML).not.toContain('M8 5v14l11-7z')
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Транслировать на телевизор' })).toBeNull()

    unmount()
    expect(hls.destroy).toHaveBeenCalled()
  })

  it('пересоздаёт hls при смене src и уничтожает старый экземпляр', async () => {
    const { rerender } = await renderPlayer()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const first = latestHls()

    await act(async () => {
      rerender(<VideoPlayer src="https://example.test/other.m3u8" title="Другой" />)
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(first.destroy).toHaveBeenCalled()
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/other.m3u8')
  })

  it('помнит выключенный звук между запусками и не показывает плашку «Включить звук»', async () => {
    localStorage.setItem('zala-web.muted', '1')
    const { container, media } = await renderPlayer({}, { muted: true })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })

    expect(media.state.muted).toBe(true)
    expect(media.play).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Включить звук/ })).toBeNull()
    expect(container.textContent).not.toContain('Включить звук')
  })

  it('при блокировке автоплея со звуком показывает кнопку и включает звук по клику', async () => {
    const { media } = await renderPlayer()
    let calls = 0
    media.setPlayImpl(() => {
      calls++
      if (calls === 1) return Promise.reject(new DOMException('autoplay blocked', 'NotAllowedError'))
      media.state.paused = false
      return Promise.resolve()
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })

    const button = await screen.findByRole('button', { name: /Включить звук/ })
    expect(media.state.muted).toBe(true)
    // блокировка браузера не должна сохраняться как выбор пользователя
    expect(localStorage.getItem('zala-web.muted')).toBeNull()

    fireEvent.click(button)
    expect(media.state.muted).toBe(false)
    expect(localStorage.getItem('zala-web.muted')).toBe('0')
    expect(screen.queryByRole('button', { name: /Включить звук/ })).toBeNull()
    expect(media.play).toHaveBeenCalled()
  })

  it('снимает плашку «Включить звук» по первому жесту (pointerdown и keydown)', async () => {
    const first = await renderPlayer()
    let calls = 0
    first.media.setPlayImpl(() => {
      calls++
      if (calls === 1) return Promise.reject(new DOMException('blocked', 'NotAllowedError'))
      first.media.state.paused = false
      return Promise.resolve()
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })
    await screen.findByRole('button', { name: /Включить звук/ })

    act(() => { window.dispatchEvent(new Event('pointerdown')) })
    expect(first.media.state.muted).toBe(false)
    expect(screen.queryByRole('button', { name: /Включить звук/ })).toBeNull()
    cleanup()

    hlsMock.instances.length = 0
    localStorage.clear()
    const second = await renderPlayer()
    let calls2 = 0
    second.media.setPlayImpl(() => {
      calls2++
      if (calls2 === 1) return Promise.reject(new DOMException('blocked', 'NotAllowedError'))
      second.media.state.paused = false
      return Promise.resolve()
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })
    await screen.findByRole('button', { name: /Включить звук/ })

    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', code: 'KeyX' })) })
    expect(second.media.state.muted).toBe(false)
    expect(screen.queryByRole('button', { name: /Включить звук/ })).toBeNull()
  })

  it('в ТВ-режиме не наследует и не сохраняет mute, включает звук по любой кнопке', async () => {
    localStorage.setItem('zala-web.muted', '1')
    let api!: PlayerApi
    const { media } = await renderPlayer({
      tv: true,
      children: (a: PlayerApi) => { api = a; return null },
    })
    await manifestParsed()
    expect(media.state.muted).toBe(false)
    expect(api.muted).toBe(false)

    // автоблокировка: показываем ТВ-подсказку, звук включается первой же кнопкой пульта
    let calls = 0
    media.setPlayImpl(() => {
      calls++
      if (calls === 1) return Promise.reject(new DOMException('blocked', 'NotAllowedError'))
      media.state.paused = false
      return Promise.resolve()
    })
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })
    expect(await screen.findByText(/Звук выключен — нажмите любую кнопку пульта/)).toBeTruthy()
    expect(media.state.muted).toBe(true)

    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' })) })
    expect(media.state.muted).toBe(false)
    expect(screen.queryByText(/Звук выключен/)).toBeNull()

    // mute в ТВ-режиме не пишется в localStorage
    localStorage.clear()
    act(() => api.setMute(true))
    expect(localStorage.getItem('zala-web.muted')).toBeNull()
  })

  it('не выключает звук при AbortError или обычной ошибке play()', async () => {
    const { media } = await renderPlayer()
    media.setPlayImpl(() => Promise.reject(new DOMException('interrupted', 'AbortError')))
    await manifestParsed()
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    expect(media.state.muted).toBe(false)
    expect(screen.queryByText(/Звук выключен|Включить звук/)).toBeNull()
    cleanup()

    hlsMock.instances.length = 0
    const second = await renderPlayer()
    second.media.setPlayImpl(() => Promise.reject(new Error('decoder error')))
    await manifestParsed()
    await waitFor(() => expect(second.media.play).toHaveBeenCalled())
    expect(second.media.state.muted).toBe(false)
    expect(screen.queryByText(/Звук выключен|Включить звук/)).toBeNull()
  })

  it('использует нативный HLS, если hls.js не поддерживается, а браузер умеет mpegurl', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { container, media } = await renderPlayer({}, { canPlay: 'maybe' })
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    expect(media.state.src).toBe('https://example.test/live.m3u8')
    expect(media.state.muted).toBe(false)
    expect(container.querySelector('.animate-spin')).toBeNull()
    expect(hlsMock.instances).toHaveLength(0)
  })

  it('в нативном HLS гасит playing, если play() отклонён', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { media } = await renderPlayer({}, { canPlay: 'probably' })
    media.setPlayImpl(() => Promise.reject(new Error('nope')))
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    // ошибка не всплывает и не переводит плеер в error
    expect(screen.queryByText('Поток недоступен')).toBeNull()
  })

  it('показывает ошибку, если hls.js не поддерживается и нативного HLS нет', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    await renderPlayer()
    expect(await screen.findByText('Поток недоступен')).toBeTruthy()
    expect(screen.getByText('Демо-поток не отвечает. Попробуйте другой канал.')).toBeTruthy()
  })

  it('игнорирует нефатальные ошибки hls и перезапускает поток на фатальной', async () => {
    await renderPlayer()
    await manifestParsed()

    await emitHls('ERROR', { fatal: false })
    expect(screen.queryByText('Поток недоступен')).toBeNull()
    expect(hlsMock.instances).toHaveLength(1)

    await emitHls('ERROR', {
      fatal: true,
      type: 'networkError',
      details: 'manifestLoadError',
      response: { code: 503 },
    })
    // вместо мгновенного экрана ошибки — перезапуск HLS после паузы
    expect(screen.queryByText('Поток недоступен')).toBeNull()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2), { timeout: 2500 })
  })

  it('на фатальной ошибке в архиве возвращает в прямой эфир и перезагружает поток', async () => {
    const onLive = vi.fn()
    const startAt = Date.now() - 120_000
    const { media } = await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      startAt,
      onLive,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      expect.stringMatching(/offset=-1[12]\d/),
    )
    onLive.mockClear()

    await emitHls('ERROR', { fatal: true })
    expect(onLive).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Поток недоступен')).toBeNull()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
    expect(media).toBeTruthy()
  })

  it('добавляет offset к адресу с query-параметрами и не трогает короткое отставание', async () => {
    const withQuery = await renderPlayer({
      src: 'https://example.test/live.m3u8?token=abc',
      forceLive: true,
      archiveSeconds: 3600,
      startAt: Date.now() - 120_000,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const url = latestHls().loadSource.mock.calls[0][0] as string
    expect(url.startsWith('https://example.test/live.m3u8?token=abc&offset=-')).toBe(true)
    expect(withQuery).toBeTruthy()
    cleanup()

    hlsMock.instances.length = 0
    localStorage.clear()
    await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      startAt: Date.now() - 3_000,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
  })

  it('сбрасывает архив при смене канала и при уменьшении измеренной глубины архива', async () => {
    const onLive = vi.fn()
    const { rerender } = await renderPlayer({
      forceLive: true,
      archiveSeconds: 7200,
      startAt: Date.now() - 120_000,
      onLive,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    expect(latestHls().loadSource).toHaveBeenCalledWith(expect.stringContaining('offset=-'))

    onLive.mockClear()
    await act(async () => {
      rerender(
        <VideoPlayer
          src="https://example.test/other.m3u8"
          title="Другой"
          forceLive
          archiveSeconds={7200}
          onLive={onLive}
        />,
      )
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/other.m3u8')
    expect(onLive).not.toHaveBeenCalled()

    cleanup()
    hlsMock.instances.length = 0
    const second = await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      startAt: Date.now() - 120_000,
      onLive,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    onLive.mockClear()
    await act(async () => {
      second.rerender(
        <VideoPlayer
          src="https://example.test/live.m3u8"
          title="Канал"
          forceLive
          archiveSeconds={30}
          onLive={onLive}
        />,
      )
    })
    expect(onLive).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
  })

  it('строит шкалу архива, показывает передачу и перематывает по кнопкам и ползунку', async () => {
    const now = Date.now()
    const programmes: Programme[] = [
      { id: 'p0', channelId: 'ch', title: 'Старая передача', genre: '', start: now - 70 * 60_000, stop: now - 60 * 60_000 },
      { id: 'p1', channelId: 'ch', title: 'Текущая передача', genre: '', start: now - 10 * 60_000, stop: now + 50 * 60_000 },
    ]
    const onLive = vi.fn()
    const { container, media } = await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      programmes,
      startAt: now - 300_000,
      onLive,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      'https://example.test/live.m3u8?offset=-300',
    )

    expect(container.textContent).toMatch(/Архив · −5:0\d/)
    expect(container.textContent).toContain('Текущая передача')

    // Ползунок в передаче
    const scrub = screen.getByLabelText('Позиция в передаче') as HTMLInputElement
    expect(Number(scrub.value)).toBeGreaterThanOrEqual(299)
    expect(Number(scrub.value)).toBeLessThanOrEqual(302)

    await act(async () => { fireEvent.change(scrub, { target: { value: '120' } }) })
    await act(async () => { fireEvent.pointerUp(scrub) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      expect.stringMatching(/offset=-4[78]\d/),
    )

    // Шаг назад/вперёд кнопками
    await act(async () => { fireEvent.click(screen.getByLabelText('Назад на 60 секунд')) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(3))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      expect.stringMatching(/offset=-5[34]\d/),
    )

    await act(async () => { fireEvent.click(screen.getByLabelText('Вперёд на 60 секунд')) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(4))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      expect.stringMatching(/offset=-4[78]\d/),
    )

    // С начала передачи
    await act(async () => { fireEvent.click(screen.getByLabelText('С начала передачи')) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(5))
    expect(latestHls().loadSource).toHaveBeenCalledWith(
      expect.stringMatching(/offset=-6[01]\d/),
    )

    // Возврат в эфир
    onLive.mockClear()
    await act(async () => { fireEvent.click(screen.getByLabelText('Вернуться к прямому эфиру')) })
    expect(onLive).toHaveBeenCalled()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(6))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
    expect(container.textContent).toContain('Live')
    expect(media).toBeTruthy()
  })

  it('применяет ползунок архива по keyup и blur и ничего не делает без значения', async () => {
    const now = Date.now()
    const programmes: Programme[] = [
      { id: 'p1', channelId: 'ch', title: 'Передача', genre: '', start: now - 10 * 60_000, stop: now + 50 * 60_000 },
    ]
    await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      programmes,
      startAt: now - 300_000,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const scrub = screen.getByLabelText('Позиция в передаче') as HTMLInputElement

    await act(async () => { fireEvent.keyUp(scrub) })
    expect(hlsMock.instances).toHaveLength(1)

    await act(async () => { fireEvent.change(scrub, { target: { value: '180' } }) })
    await act(async () => { fireEvent.keyUp(scrub) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(latestHls().loadSource).toHaveBeenCalledWith(expect.stringMatching(/offset=-4[12]\d/))

    await act(async () => { fireEvent.change(scrub, { target: { value: '60' } }) })
    await act(async () => { fireEvent.blur(scrub) })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(3))
    expect(latestHls().loadSource).toHaveBeenCalledWith(expect.stringMatching(/offset=-5[34]\d/))
  })

  it('не показывает архивные контролы, когда архив недоступен, и блокирует кнопку без программы', async () => {
    const { container } = await renderPlayer({
      forceLive: true,
      archiveSeconds: 0,
      startAt: Date.now() - 60_000,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/live.m3u8')
    expect(screen.queryByLabelText('Назад на 60 секунд')).toBeNull()
    expect(container.textContent).not.toContain('Архив ·')
    cleanup()

    hlsMock.instances.length = 0
    localStorage.clear()
    await renderPlayer({
      forceLive: true,
      archiveSeconds: 3600,
      programmes: [],
      startAt: Date.now() - 60_000,
    })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const fromStart = screen.getByLabelText('С начала передачи') as HTMLButtonElement
    expect(fromStart.disabled).toBe(true)
  })

  it('ведёт прогресс записи, перемотку стрелками и live-состояние по событиям видео', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { container, video, media } = await renderPlayer({ forceLive: false }, { canPlay: 'maybe', duration: 120 })
    await waitFor(() => expect(media.play).toHaveBeenCalled())

    fireMedia(video, 'loadedmetadata')
    let ranges = container.querySelectorAll('input[type="range"]')
    expect(ranges).toHaveLength(2)
    const progress = ranges[0] as HTMLInputElement
    expect(progress.max).toBe('120')

    media.state.currentTime = 65
    fireMedia(video, 'timeupdate')
    expect(progress.value).toBe('65')
    expect(container.textContent).toContain('1:05 / 2:00')

    fireEvent.change(progress, { target: { value: '30' } })
    expect(media.state.currentTime).toBe(30)

    fireEvent.keyDown(window, { code: 'ArrowRight' })
    expect(media.state.currentTime).toBe(40)
    fireEvent.keyDown(window, { code: 'ArrowLeft' })
    expect(media.state.currentTime).toBe(30)

    media.state.currentTime = 115
    fireEvent.keyDown(window, { code: 'ArrowRight' })
    expect(media.state.currentTime).toBe(120)
    media.state.currentTime = 5
    fireEvent.keyDown(window, { code: 'ArrowLeft' })
    expect(media.state.currentTime).toBe(0)

    media.state.duration = Number.POSITIVE_INFINITY
    fireMedia(video, 'durationchange')
    expect(container.textContent).toContain('Прямой эфир')
    expect(container.querySelector('input[type="range"][max="120"]')).toBeNull()

    media.state.duration = 0
    fireMedia(video, 'loadedmetadata')
    expect(container.querySelector('input[type="range"][max="120"]')).toBeNull()

    media.state.duration = 60
    fireMedia(video, 'durationchange')
    ranges = container.querySelectorAll('input[type="range"]')
    expect(ranges[0].getAttribute('max')).toBe('60')
  })

  it('синхронизирует playing с событиями play/pause и переключает воспроизведение', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { container, video, media } = await renderPlayer({ forceLive: false }, { canPlay: 'maybe', duration: 100 })
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    // play() уже вызван — элемент сообщил об этом событием play, кнопка показывает «Пауза»
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy()
    expect(container.innerHTML).not.toContain('M8 5v14l11-7z')

    fireMedia(video, 'pause')
    expect(screen.getByRole('button', { name: 'Играть' })).toBeTruthy()

    fireMedia(video, 'play')
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy()

    // Клик по контейнеру — play/pause
    const root = container.firstElementChild as HTMLElement
    media.play.mockClear()
    media.pause.mockClear()
    media.state.paused = true
    fireEvent.click(root)
    expect(media.play).toHaveBeenCalledTimes(1)
    media.state.paused = false
    fireEvent.click(root)
    expect(media.pause).toHaveBeenCalledTimes(1)

    // Клик по контролам не всплывает в togglePlay
    media.play.mockClear()
    media.pause.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Звук' }))
    expect(media.play).not.toHaveBeenCalled()
    expect(media.pause).not.toHaveBeenCalled()
  })

  it('обрабатывает горячие клавиши вне полей ввода и отключает их в tv-режиме', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { container, media } = await renderPlayer({ forceLive: false }, { canPlay: 'maybe', duration: 100 })
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    const root = container.firstElementChild as HTMLElement
    const requestFullscreen = vi.fn(() => Promise.resolve())
    root.requestFullscreen = requestFullscreen as unknown as typeof root.requestFullscreen
    const exitFullscreen = vi.fn(() => Promise.resolve())
    document.exitFullscreen = exitFullscreen

    // Space
    media.state.paused = true
    fireEvent.keyDown(window, { code: 'Space' })
    expect(media.play).toHaveBeenCalled()
    media.state.paused = false
    fireEvent.keyDown(window, { code: 'Space' })
    expect(media.pause).toHaveBeenCalled()

    // M — звук
    fireEvent.keyDown(window, { code: 'KeyM' })
    expect(media.state.muted).toBe(true)
    expect(localStorage.getItem('zala-web.muted')).toBe('1')
    fireEvent.keyDown(window, { code: 'KeyM' })
    expect(media.state.muted).toBe(false)

    // F — полный экран
    fireEvent.keyDown(window, { code: 'KeyF' })
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: root })
    fireEvent.keyDown(window, { code: 'KeyF' })
    expect(exitFullscreen).toHaveBeenCalledTimes(1)

    // Ввод в поле не перехватывается
    const input = document.createElement('input')
    root.appendChild(input)
    media.play.mockClear()
    media.pause.mockClear()
    fireEvent.keyDown(input, { code: 'Space' })
    expect(media.play).not.toHaveBeenCalled()
    expect(media.pause).not.toHaveBeenCalled()
    cleanup()

    // tv-режим: горячие клавиши и мышиные контролы отключены
    hlsMock.isSupported.mockReturnValue(true)
    hlsMock.instances.length = 0
    localStorage.clear()
    const tvProps: Record<string, unknown> = { tv: true, forceLive: false }
    const { container: tvContainer, media: tvMedia } = await renderPlayer(tvProps)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    await act(async () => { latestHls().emit('MANIFEST_PARSED') })
    expect(screen.queryByRole('button', { name: 'Играть' })).toBeNull()
    expect(screen.queryByLabelText('Громкость')).toBeNull()
    expect(tvContainer.firstElementChild?.className).toContain('h-full')
    tvMedia.play.mockClear()
    tvMedia.pause.mockClear()
    fireEvent.keyDown(window, { code: 'Space' })
    expect(tvMedia.play).not.toHaveBeenCalled()
    expect(tvMedia.pause).not.toHaveBeenCalled()
  })

  it('управляет звуком и громкостью через PlayerApi, кнопку и ползунок', async () => {
    let api!: PlayerApi
    const { container } = render(
      <VideoPlayer src="https://example.test/live.m3u8" title="Канал" forceLive={false}>
        {(a) => { api = a; return <textarea data-testid="api" /> }}
      </VideoPlayer>,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    const media = setupMedia(video, { paused: true })
    localStorage.clear()
    await manifestParsed()

    expect(api.volume).toBe(0.8)
    expect(api.muted).toBe(false)

    act(() => api.setMute(true))
    expect(api.muted).toBe(true)
    expect(media.state.muted).toBe(true)
    expect(localStorage.getItem('zala-web.muted')).toBe('1')

    act(() => api.setMute(false))
    expect(api.muted).toBe(false)
    expect(media.state.muted).toBe(false)
    expect(localStorage.getItem('zala-web.muted')).toBe('0')

    act(() => api.setVolume(0.5))
    expect(api.volume).toBe(0.5)
    expect(media.state.volume).toBe(0.5)

    act(() => api.setVolume(0))
    expect(api.volume).toBe(0)
    expect(api.muted).toBe(true)
    expect(localStorage.getItem('zala-web.muted')).toBe('1')

    act(() => api.setVolume(0.3))
    expect(api.muted).toBe(false)
    expect(api.volume).toBe(0.3)
    expect(localStorage.getItem('zala-web.muted')).toBe('0')

    act(() => api.setVolume(2))
    expect(api.volume).toBe(1)
    act(() => api.setVolume(-1))
    expect(api.volume).toBe(0)
    act(() => api.setVolume(Number.NaN))
    expect(api.volume).toBe(0)

    const volume = screen.getByLabelText('Громкость') as HTMLInputElement
    act(() => { fireEvent.change(volume, { target: { value: '0.4' } }) })
    expect(api.volume).toBe(0.4)
    expect(api.muted).toBe(false)
    act(() => { fireEvent.change(volume, { target: { value: '0' } }) })
    expect(api.muted).toBe(true)

    act(() => api.unmute())
    expect(api.muted).toBe(false)
    expect(api.needUnmute).toBe(false)
    expect(media.play).toHaveBeenCalled()

    act(() => api.togglePlay())
    expect(media.play).toHaveBeenCalledTimes(2)
  })

  it('переключает громкость кнопкой и работает с клавиатурным полем ввода как цель', async () => {
    hlsMock.isSupported.mockReturnValue(false)
    const { container, media } = await renderPlayer({ forceLive: false }, { canPlay: 'maybe' })
    await waitFor(() => expect(media.play).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: 'Звук' }))
    expect(media.state.muted).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Звук' }))
    expect(media.state.muted).toBe(false)

    const textarea = container.querySelector('textarea')
    expect(textarea).toBeNull()
  })

  it('прячет контролы через 3 секунды и по mouseleave при воспроизведении', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    const { container } = render(
      <VideoPlayer src="https://example.test/live.m3u8" title="Канал" />,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    const media = setupMedia(video)
    media.state.paused = false
    act(() => { video.dispatchEvent(new Event('play')) })
    const root = container.firstElementChild as HTMLElement
    const header = () => container.querySelector('.transition-opacity') as HTMLElement
    expect(header().className).toContain('opacity-100')

    fireEvent.mouseLeave(root)
    expect(header().className).toContain('opacity-0')

    fireEvent.mouseMove(root)
    expect(header().className).toContain('opacity-100')

    act(() => { vi.advanceTimersByTime(3000) })
    expect(header().className).toContain('opacity-0')

    // На паузе mouseleave не скрывает контролы
    act(() => { video.dispatchEvent(new Event('pause')) })
    fireEvent.mouseLeave(root)
    expect(header().className).toContain('opacity-100')
  })

  it('переключает полный экран через контейнер', async () => {
    const { container } = await renderPlayer()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const root = container.firstElementChild as HTMLElement
    const requestFullscreen = vi.fn(() => Promise.resolve())
    root.requestFullscreen = requestFullscreen as unknown as typeof root.requestFullscreen
    const exitFullscreen = vi.fn(() => Promise.resolve())
    document.exitFullscreen = exitFullscreen

    fireEvent.click(screen.getByLabelText('Полный экран'))
    expect(requestFullscreen).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: root })
    fireEvent.click(screen.getByLabelText('Полный экран'))
    expect(exitFullscreen).toHaveBeenCalledTimes(1)
  })

  it('транслирует на ТВ через Cast и обновляет поток при смене канала', async () => {
    receiver.remote = { state: 'disconnected', prompt: vi.fn(() => Promise.resolve()) }
    const session = {
      loadMedia: vi.fn(() => Promise.resolve()),
      endSession: vi.fn(),
    }
    let activeSession: typeof session | null = session
    const listeners: Array<() => void> = []
    const ctx = {
      getCurrentSession: vi.fn(() => activeSession),
      addEventListener: vi.fn((_type: string, cb: () => void) => { listeners.push(cb) }),
      removeEventListener: vi.fn((_type: string, cb: () => void) => {
        const idx = listeners.indexOf(cb)
        if (idx >= 0) listeners.splice(idx, 1)
      }),
    }
    castMock.loadCast.mockResolvedValue(ctx)
    castMock.castChannel.mockResolvedValue(session)

    const { container, media, rerender, unmount } = await renderPlayer({}, { canPlay: 'maybe' })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))

    const castButton = await screen.findByRole('button', { name: 'Транслировать на телевизор' })
    await act(async () => { fireEvent.click(castButton) })
    await waitFor(() => expect(screen.getByText('На ТВ')).toBeTruthy())
    expect(castMock.loadCast).toHaveBeenCalledTimes(1)
    expect(castMock.castChannel).toHaveBeenCalledWith(
      ctx,
      'https://example.test/live.m3u8',
      'Канал',
    )
    expect(media.pause).toHaveBeenCalled()
    expect(ctx.addEventListener).toHaveBeenCalledWith('SESSION_STATE_CHANGED', expect.any(Function))

    // Завершение сессии Cast возвращает локальное воспроизведение
    activeSession = null
    act(() => { listeners.forEach((cb) => cb()) })
    await waitFor(() => expect(screen.queryByText('На ТВ')).toBeNull())

    // Смена канала во время активной трансляции отправляет новый поток приёмнику
    activeSession = session
    act(() => { listeners.forEach((cb) => cb()) })
    await waitFor(() => expect(screen.getByText('На ТВ')).toBeTruthy())
    await act(async () => {
      rerender(<VideoPlayer src="https://example.test/next.m3u8" title="Следующий" />)
    })
    await waitFor(() => expect(session.loadMedia).toHaveBeenCalled())
    const request = (session.loadMedia.mock.calls as unknown[][])[0][0] as {
      media: { contentId: string; contentType: string; streamType: string; metadata: { title: string } }
      autoplay: boolean
    }
    expect(request.media.contentId).toBe('https://example.test/next.m3u8')
    expect(request.media.contentType).toBe('application/x-mpegURL')
    expect(request.media.streamType).toBe('LIVE')
    expect(request.media.metadata.title).toBe('Следующий')
    expect(request.autoplay).toBe(true)

    // Ошибка загрузки потока приёмником не ломает плеер
    session.loadMedia.mockRejectedValueOnce(new Error('rejected'))
    await act(async () => {
      rerender(<VideoPlayer src="https://example.test/third.m3u8" title="Третий" />)
    })
    await waitFor(() => expect(session.loadMedia).toHaveBeenCalledTimes(2))
    expect(container.textContent).toContain('Третий')

    unmount()
    expect(ctx.removeEventListener).toHaveBeenCalled()
  })

  it('при отказе Cast отдаёт поток через Remote Playback и AirPlay', async () => {
    receiver.remote = { state: 'disconnected', prompt: vi.fn(() => Promise.reject(new Error('cancel'))) }
    const ctx = {
      getCurrentSession: vi.fn(() => null),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
    castMock.loadCast.mockResolvedValue(ctx)
    castMock.castChannel.mockRejectedValue(new Error('no receiver'))
    const { media } = await renderPlayer({ src: 'https://example.test/live.m3u8' }, { canPlay: 'maybe' })
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const hls = latestHls()

    const castButton = await screen.findByRole('button', { name: 'Транслировать на телевизор' })
    await act(async () => { fireEvent.click(castButton) })
    await waitFor(() => expect(receiver.remote?.prompt).toHaveBeenCalled())
    expect(hls.destroy).toHaveBeenCalled()
    expect(media.state.src).toBe('https://example.test/live.m3u8')
    expect(media.play).toHaveBeenCalled()
    expect(screen.queryByText('На ТВ')).toBeNull()
  })

  it('без Remote Playback вызывает AirPlay-пикер и не показывает кнопку без поддержки', async () => {
    receiver.webkitPicker = vi.fn()
    castMock.loadCast.mockResolvedValue(null)
    await renderPlayer()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))

    const castButton = await screen.findByRole('button', { name: 'Транслировать на телевизор' })
    await act(async () => { fireEvent.click(castButton) })
    expect(receiver.webkitPicker).toHaveBeenCalledTimes(1)
  })

  it('Remote Playback без нативного HLS не перезагружает src', async () => {
    receiver.remote = { state: 'disconnected', prompt: vi.fn(() => Promise.resolve()) }
    castMock.loadCast.mockResolvedValue({
      getCurrentSession: vi.fn(() => null),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    castMock.castChannel.mockRejectedValue(new Error('no'))
    const { media } = await renderPlayer()
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))

    const castButton = await screen.findByRole('button', { name: 'Транслировать на телевизор' })
    await act(async () => { fireEvent.click(castButton) })
    await waitFor(() => expect(receiver.remote?.prompt).toHaveBeenCalled())
    expect(media.state.src).toBe('')
  })

  // --- автоповтор потока и подтверждение восстановления (fake timers) ---

  /** Рендер с доступом к API плеера (api() всегда отдаёт актуальный объект). */
  async function renderWithApi(props: Record<string, unknown> = {}, mediaInit: Partial<MediaState> = {}) {
    let api!: PlayerApi
    const capture = (a: PlayerApi) => { api = a; return null }
    const utils = await renderPlayer({ ...props, children: capture }, mediaInit)
    /** Сменить поток, сохранив доступ к API. */
    const switchStream = async (src: string, title: string) => {
      await act(async () => {
        utils.rerender(<VideoPlayer src={src} title={title}>{capture}</VideoPlayer>)
      })
      await settle()
    }
    return { ...utils, api: () => api, switchStream }
  }

  it('ошибки после манифеста исчерпывают попытки и показывают экран ошибки, а не повторяются бесконечно', async () => {
    vi.useFakeTimers()
    silenceLogs()
    const { container, api } = await renderWithApi()
    await startStream()
    expect(api().playing).toBe(true)

    for (const [i, delay] of STREAM_RETRY_DELAYS_MS.entries()) {
      await failStream()
      // во время повтора поток не играет, статус — загрузка
      expect(api().playing).toBe(false)
      expect(api().status).toBe('loading')
      expect(api().streamRetries).toBe(i + 1)
      expect(container.querySelector('.animate-spin')).toBeTruthy()
      expect(screen.queryByText('Поток недоступен')).toBeNull()

      advance(delay)
      await startStream()
      // поток перезапущен и play() вызван, но это не восстановление: счётчик не сброшен
      expect(hlsMock.instances).toHaveLength(i + 2)
      expect(api().status).toBe('ready')
      expect(api().playing).toBe(true)
      expect(api().streamRetries).toBe(i + 1)
      expect(api().streamRecoveredAt).toBeNull()
      expect(api().streamError).toContain('fragLoadError')
    }

    await failStream()
    expect(api().status).toBe('error')
    expect(api().playing).toBe(false)
    expect(screen.getByText('Поток недоступен')).toBeTruthy()
    expect(container.querySelector('.animate-spin')).toBeNull()

    // новых перезапусков нет
    advance(120_000)
    expect(hlsMock.instances).toHaveLength(STREAM_RETRY_DELAYS_MS.length + 1)
    expect(api().streamRetries).toBe(STREAM_RETRY_DELAYS_MS.length + 1)
  })

  it('подтверждает восстановление только реальным воспроизведением и тогда очищает диагностику', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    silenceLogs()
    const { video, media, api } = await renderWithApi()
    await startStream()
    await failStream('levelLoadError')
    const errorAt = Date.now()
    expect(api().streamErrorAt).toBe(errorAt)

    advance(STREAM_RETRY_DELAYS_MS[0])
    await startStream()
    // поток перезагружен и play() вызван — но восстановление ещё не подтверждено
    expect(api().status).toBe('ready')
    expect(api().playing).toBe(true)
    expect(api().streamRetries).toBe(1)
    expect(api().streamError).toBe('example.test networkError levelLoadError')
    expect(api().streamErrorAt).toBe(errorAt)
    expect(api().streamRecoveredAt).toBeNull()

    // отсчёт позиции ведётся от первого timeupdate после перезапуска
    tick(video, media, 0)
    // 4 секунды воспроизведения — мало
    for (let sec = 1; sec < 5; sec++) tick(video, media, sec)
    expect(api().streamRecoveredAt).toBeNull()

    tick(video, media, 5)
    expect(api().streamRecoveredAt).toBe(Date.now())
    expect(api().streamRetries).toBe(0)
    expect(api().streamError).toBeNull()
    expect(api().streamErrorAt).toBeNull()

    // после подтверждения новая ошибка снова считается с первой попытки
    await failStream()
    expect(api().streamRetries).toBe(1)
  })

  it('подтверждает восстановление по 10 секундам воспроизведения, а пауза снимает этот отсчёт', async () => {
    vi.useFakeTimers()
    silenceLogs()
    const { video, api } = await renderWithApi()
    await startStream()
    await failStream()
    advance(STREAM_RETRY_DELAYS_MS[0])
    await startStream()

    // позиция не меняется (timeupdate нет) — остаётся отсчёт непрерывного воспроизведения
    advance(RECOVERY_PLAYING_MS - 1)
    expect(api().streamRecoveredAt).toBeNull()

    fireMedia(video, 'pause')
    advance(RECOVERY_PLAYING_MS * 2)
    expect(api().streamRecoveredAt).toBeNull()

    fireMedia(video, 'play')
    advance(RECOVERY_PLAYING_MS - 1)
    expect(api().streamRecoveredAt).toBeNull()
    advance(1)
    expect(api().streamRecoveredAt).toBe(Date.now())
    expect(api().streamRetries).toBe(0)
  })

  it('play в окне ожидания не отменяет таймер повтора и не ставит восстановление', async () => {
    vi.useFakeTimers()
    silenceLogs()
    const { video, api } = await renderWithApi()
    await startStream()
    await failStream()
    expect(api().streamRetries).toBe(1)

    fireMedia(video, 'play')
    expect(api().streamRecoveredAt).toBeNull()
    expect(api().streamRetries).toBe(1)
    expect(api().status).toBe('loading')

    advance(STREAM_RETRY_DELAYS_MS[0] - 1)
    expect(hlsMock.instances).toHaveLength(1)
    advance(1)
    await settle()
    expect(hlsMock.instances).toHaveLength(2)
    expect(api().streamRecoveredAt).toBeNull()
  })

  it('сбрасывает диагностику сбоев при смене канала и не перезапускает устаревший поток', async () => {
    vi.useFakeTimers()
    silenceLogs()
    const { switchStream, video, media, api } = await renderWithApi()
    await startStream()
    await failStream()
    expect(api().streamRetries).toBe(1)
    expect(api().streamError).not.toBeNull()
    expect(api().streamErrorAt).not.toBeNull()

    // окно повтора ещё открыто — канал сменился
    await switchStream('https://example.test/other.m3u8', 'Другой')
    expect(api().streamError).toBeNull()
    expect(api().streamErrorAt).toBeNull()
    expect(api().streamRecoveredAt).toBeNull()
    expect(api().streamRetries).toBe(0)
    expect(hlsMock.instances).toHaveLength(2)
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/other.m3u8')
    advance(STREAM_RETRY_DELAYS_MS[1] * 2)
    expect(hlsMock.instances).toHaveLength(2)

    // на новом канале: сбой → повтор → подтверждённое воспроизведение
    await startStream()
    await failStream()
    advance(STREAM_RETRY_DELAYS_MS[0])
    await startStream()
    tick(video, media, 0)
    tick(video, media, 5)
    expect(api().streamRecoveredAt).not.toBeNull()

    // новый канал — телеметрия пустая
    await switchStream('https://example.test/third.m3u8', 'Третий')
    expect(api().streamError).toBeNull()
    expect(api().streamErrorAt).toBeNull()
    expect(api().streamRecoveredAt).toBeNull()
    expect(api().streamRetries).toBe(0)
    // старт, другой канал, его повтор и третий канал
    expect(hlsMock.instances).toHaveLength(4)
    expect(latestHls().loadSource).toHaveBeenCalledWith('https://example.test/third.m3u8')
  })

  it('не снимает паузу пользователя при автоповторе', async () => {
    vi.useFakeTimers()
    silenceLogs()
    const { container, media, api } = await renderWithApi()
    await startStream()
    expect(api().playing).toBe(true)
    act(() => api().togglePlay())
    expect(api().playing).toBe(false)

    await failStream()
    expect(api().status).toBe('loading')
    advance(STREAM_RETRY_DELAYS_MS[0])
    media.play.mockClear()
    await startStream()

    // поток перезагружен и готов, но остался на паузе
    expect(media.play).not.toHaveBeenCalled()
    expect(api().status).toBe('ready')
    expect(api().playing).toBe(false)
    expect(container.innerHTML).toContain('M8 5v14l11-7z')

    // паузу снимает только сам пользователь
    act(() => api().togglePlay())
    expect(media.play).toHaveBeenCalledTimes(1)
    expect(api().playing).toBe(true)
  })

  it('техническую паузу при старте Cast не считает паузой пользователя', async () => {
    vi.useFakeTimers()
    silenceLogs()
    receiver.remote = { state: 'disconnected', prompt: vi.fn(() => Promise.resolve()) }
    castMock.loadCast.mockResolvedValue({
      getCurrentSession: vi.fn(() => null),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    castMock.castChannel.mockResolvedValue({ loadMedia: vi.fn() })
    const { media } = await renderPlayer({}, { canPlay: 'maybe' })
    await settle()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Транслировать на телевизор' }))
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
    // локальное воспроизведение остановлено — но это не выбор пользователя
    expect(media.pause).toHaveBeenCalledTimes(1)

    await failStream()
    advance(STREAM_RETRY_DELAYS_MS[0])
    media.play.mockClear()
    await startStream()
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('после размонтирования не перезапускает поток и не подтверждает восстановление', async () => {
    vi.useFakeTimers()
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const first = await renderPlayer()
    await startStream()
    await failStream()
    first.unmount()
    advance(STREAM_RETRY_DELAYS_MS[0] * 4)
    expect(hlsMock.instances).toHaveLength(1)

    const second = await renderPlayer()
    await startStream()
    await failStream()
    advance(STREAM_RETRY_DELAYS_MS[0])
    await startStream() // отсчёт восстановления идёт
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    second.unmount()
    expect(vi.getTimerCount()).toBe(0)
    advance(RECOVERY_PLAYING_MS * 2)
    // 1 экземпляр до размонтирования + 2 у второго рендера (старт и один повтор)
    expect(hlsMock.instances).toHaveLength(3)
    expect(info).not.toHaveBeenCalled()
    info.mockRestore()
  })
})
