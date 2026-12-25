// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CastContext, CastSession } from './index'

const castWindow = window as unknown as { __onGCastApiAvailable?: (available: boolean) => void }

function makeCtx(overrides: Partial<CastContext> = {}): CastContext {
  return {
    setOptions: vi.fn(),
    requestSession: vi.fn(async () => ({})),
    getCurrentSession: vi.fn(() => null),
    getCastState: vi.fn(() => 'NO_DEVICES_AVAILABLE'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...overrides,
  }
}

function makeSession(loadMedia: CastSession['loadMedia'] = vi.fn(async () => ({}))): CastSession {
  return { loadMedia }
}

function installFramework(ctx: CastContext) {
  ;(window as unknown as { cast: unknown }).cast = {
    framework: {
      CastContext: { getInstance: () => ctx },
      SessionState: { SESSION_STARTED: 'STARTED', SESSION_RESUMED: 'RESUMED', SESSION_ENDED: 'ENDED' },
    },
  }
}

async function freshModule() {
  vi.resetModules()
  return import('./index')
}

beforeEach(() => {
  document.head.innerHTML = ''
  delete (window as unknown as { cast?: unknown }).cast
  delete (window as unknown as { __onGCastApiAvailable?: unknown }).__onGCastApiAvailable
})

afterEach(() => {
  vi.useRealTimers()
  delete (window as unknown as { cast?: unknown }).cast
  delete (window as unknown as { __onGCastApiAvailable?: unknown }).__onGCastApiAvailable
  document.head.innerHTML = ''
})

describe('loadCast — готовый Cast SDK', () => {
  it('использует уже доступный framework и настраивает Default Media Receiver', async () => {
    const ctx = makeCtx()
    installFramework(ctx)
    const { loadCast, CAST_RECEIVER_ID } = await freshModule()

    expect(CAST_RECEIVER_ID).toBe('CC1AD845')
    const p1 = loadCast()
    const p2 = loadCast()
    expect(p1).toBe(p2)
    await expect(p1).resolves.toBe(ctx)
    expect(ctx.setOptions).toHaveBeenCalledWith({
      receiverApplicationId: 'CC1AD845',
      autoJoinPolicy: 'origin_scoped',
    })
    // повторный вызов возвращает тот же промис
    expect(loadCast()).toBe(p1)
  })

  it('возвращает null, если framework падает при инициализации', async () => {
    ;(window as unknown as { cast: unknown }).cast = {
      framework: {
        CastContext: {
          getInstance: () => {
            throw new Error('broken cast')
          },
        },
        SessionState: {},
      },
    }
    const { loadCast } = await freshModule()
    await expect(loadCast()).resolves.toBeNull()
  })

  it('возвращает null, если setOptions бросает исключение', async () => {
    const ctx = makeCtx({
      setOptions: vi.fn(() => {
        throw new Error('bad options')
      }),
    })
    installFramework(ctx)
    const { loadCast } = await freshModule()
    await expect(loadCast()).resolves.toBeNull()
  })
})

describe('loadCast — динамическая загрузка SDK', () => {
  it('подключает скрипт и ждёт колбэк __onGCastApiAvailable(true)', async () => {
    const ctx = makeCtx()
    const { loadCast } = await freshModule()

    const promise = loadCast()
    expect(loadCast()).toBe(promise)
    const script = document.head.querySelector('script')
    expect(script).not.toBeNull()
    expect(script?.src).toContain('cast_sender.js')
    expect(script?.async).toBe(true)

    installFramework(ctx)
    castWindow.__onGCastApiAvailable?.(true)
    await expect(promise).resolves.toBe(ctx)
    expect(ctx.setOptions).toHaveBeenCalledTimes(1)
  })

  it('возвращает null, если колбэк сообщает false', async () => {
    const { loadCast } = await freshModule()
    const promise = loadCast()
    castWindow.__onGCastApiAvailable?.(false)
    await expect(promise).resolves.toBeNull()
  })

  it('возвращает null, если колбэк true, но framework так и не появился', async () => {
    const { loadCast } = await freshModule()
    const promise = loadCast()
    castWindow.__onGCastApiAvailable?.(true)
    await expect(promise).resolves.toBeNull()
  })

  it('возвращает null при ошибке загрузки скрипта', async () => {
    const { loadCast } = await freshModule()
    const promise = loadCast()
    const script = document.head.querySelector('script')!
    script.onerror?.(new Event('error'))
    await expect(promise).resolves.toBeNull()
  })

  it('возвращает null по таймауту 8 секунд', async () => {
    vi.useFakeTimers()
    const { loadCast } = await freshModule()
    const promise = loadCast()

    let settled = false
    void promise.then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(7999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(promise).resolves.toBeNull()
  })

  it('повторный колбэк после первого результата ничего не меняет', async () => {
    const ctx = makeCtx()
    const { loadCast } = await freshModule()
    const promise = loadCast()
    castWindow.__onGCastApiAvailable?.(false)
    installFramework(ctx)
    castWindow.__onGCastApiAvailable?.(true)
    await expect(promise).resolves.toBeNull()
    // промис уже завершён и повторно не перерезолвится
    expect(ctx.setOptions).toHaveBeenCalledTimes(1)
  })
})

describe('loadCast — повтор после неудачи', () => {
  it('после ошибки загрузки скрипта следующее нажатие загружает SDK заново', async () => {
    const ctx = makeCtx()
    const { loadCast } = await freshModule()
    const failed = loadCast()
    document.head.querySelector('script')!.onerror?.(new Event('error'))
    await expect(failed).resolves.toBeNull()

    installFramework(ctx)
    const retry = loadCast()
    expect(retry).not.toBe(failed)
    // нерабочий тег прошлой попытки заменён новым
    const scripts = document.head.querySelectorAll('script')
    expect(scripts).toHaveLength(1)
    expect(scripts[0].src).toContain('cast_sender.js')

    castWindow.__onGCastApiAvailable?.(true)
    await expect(retry).resolves.toBe(ctx)
    // успех запоминается — повторной загрузки нет
    expect(loadCast()).toBe(retry)
    expect(document.head.querySelectorAll('script')).toHaveLength(1)
  })

  it('после ответа SDK «недоступно» следующее нажатие пробует снова', async () => {
    const { loadCast } = await freshModule()
    const first = loadCast()
    castWindow.__onGCastApiAvailable?.(false)
    await expect(first).resolves.toBeNull()

    const second = loadCast()
    expect(second).not.toBe(first)
    const ctx = makeCtx()
    installFramework(ctx)
    castWindow.__onGCastApiAvailable?.(true)
    await expect(second).resolves.toBe(ctx)
  })

  it('после ошибки инициализации framework следующее нажатие пробует снова', async () => {
    ;(window as unknown as { cast: unknown }).cast = {
      framework: {
        CastContext: { getInstance: () => { throw new Error('broken cast') } },
        SessionState: {},
      },
    }
    const { loadCast } = await freshModule()
    await expect(loadCast()).resolves.toBeNull()

    const ctx = makeCtx()
    installFramework(ctx)
    await expect(loadCast()).resolves.toBe(ctx)
  })

  it('после таймаута следующее нажатие пробует снова', async () => {
    vi.useFakeTimers()
    const { loadCast } = await freshModule()
    const first = loadCast()
    await vi.advanceTimersByTimeAsync(8000)
    await expect(first).resolves.toBeNull()

    const second = loadCast()
    expect(second).not.toBe(first)
    castWindow.__onGCastApiAvailable?.(false)
    await expect(second).resolves.toBeNull()
  })

  it('пока попытка идёт, повторные вызовы ждут её же', async () => {
    const { loadCast } = await freshModule()
    const first = loadCast()
    expect(loadCast()).toBe(first)
    castWindow.__onGCastApiAvailable?.(false)
    await expect(first).resolves.toBeNull()
  })
})

describe('castChannel', () => {
  it('запускает сессию и передаёт HLS-поток в Default Media Receiver', async () => {
    const loadMedia = vi.fn(async (_request: Parameters<CastSession['loadMedia']>[0]): Promise<unknown> => 'loaded')
    const session = makeSession(loadMedia)
    const ctx = makeCtx({
      requestSession: vi.fn(async () => session),
      getCurrentSession: vi.fn(() => session),
    })
    const { castChannel } = await freshModule()

    await expect(castChannel(ctx, 'https://example.com/live.m3u8', 'Первый канал')).resolves.toBe(session)
    expect(ctx.requestSession).toHaveBeenCalledTimes(1)
    expect(loadMedia).toHaveBeenCalledWith({
      media: {
        contentId: 'https://example.com/live.m3u8',
        contentType: 'application/x-mpegURL',
        streamType: 'LIVE',
        metadata: { type: 0, title: 'Первый канал' },
      },
      autoplay: true,
    })
  })

  it('без названия не передаёт metadata', async () => {
    const loadMedia = vi.fn(async (_request: Parameters<CastSession['loadMedia']>[0]): Promise<unknown> => 'loaded')
    const session = makeSession(loadMedia)
    const ctx = makeCtx({
      requestSession: vi.fn(async () => session),
      getCurrentSession: vi.fn(() => session),
    })
    const { castChannel } = await freshModule()

    await castChannel(ctx, 'https://example.com/live.m3u8')

    expect(loadMedia.mock.calls[0][0]).toMatchObject({
      media: { contentId: 'https://example.com/live.m3u8', metadata: undefined },
    })
  })

  it('продолжает, если пользователь отменил выбор устройства', async () => {
    const session = makeSession()
    const ctx = makeCtx({
      requestSession: vi.fn(async () => { throw new Error('cancelled') }),
      getCurrentSession: vi.fn(() => session),
    })
    const { castChannel } = await freshModule()

    await expect(castChannel(ctx, 'https://example.com/live.m3u8')).resolves.toBe(session)
  })

  it('бросает ошибку, если сессия не создана', async () => {
    const ctx = makeCtx({
      requestSession: vi.fn(async () => { throw new Error('cancelled') }),
      getCurrentSession: vi.fn(() => null),
    })
    const { castChannel } = await freshModule()

    await expect(castChannel(ctx, 'https://example.com/live.m3u8')).rejects.toThrow('Сессия трансляции не создана')
  })

  it('пробрасывает ошибку loadMedia', async () => {
    const session = makeSession(vi.fn(async () => { throw new Error('load failed') }))
    const ctx = makeCtx({
      requestSession: vi.fn(async () => session),
      getCurrentSession: vi.fn(() => session),
    })
    const { castChannel } = await freshModule()

    await expect(castChannel(ctx, 'https://example.com/live.m3u8')).rejects.toThrow('load failed')
  })
})
