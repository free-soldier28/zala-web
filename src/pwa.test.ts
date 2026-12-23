// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupPwaUpdates } from './pwa'

type SwMock = {
  controller: unknown
  addEventListener: ReturnType<typeof vi.fn>
  register: ReturnType<typeof vi.fn>
}

function installSw(controller: unknown = {}): SwMock {
  const sw: SwMock = {
    controller,
    addEventListener: vi.fn(),
    register: vi.fn(async () => ({})),
  }
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  return sw
}

function loadHandler(spy: ReturnType<typeof vi.spyOn>): () => void {
  const calls = spy.mock.calls as unknown as Array<[string, () => void]>
  const call = calls.find(([type]) => type === 'load')
  return call?.[1] as () => void
}

function changeHandler(sw: SwMock): () => void {
  const calls = sw.addEventListener.mock.calls as unknown as Array<[string, () => void]>
  const call = calls.find(([type]) => type === 'controllerchange')
  return call?.[1] as () => void
}

describe('setupPwaUpdates — автообновление service worker', () => {
  afterEach(() => {
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
    vi.restoreAllMocks()
  })

  it('регистрирует SW и перезагружает страницу при смене контроллера', () => {
    const sw = installSw({})
    const reload = vi.fn()
    const add = vi.spyOn(window, 'addEventListener')

    setupPwaUpdates(reload)
    loadHandler(add)()
    expect(sw.register).toHaveBeenCalledWith('./sw.js', { scope: './', updateViaCache: 'none' })

    changeHandler(sw)()
    expect(reload).toHaveBeenCalledTimes(1)
    // повторный controllerchange не вызывает повторную перезагрузку
    changeHandler(sw)()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('при первой установке без контроллера не перезагружает страницу', () => {
    const sw = installSw(null)
    const add = vi.spyOn(window, 'addEventListener')
    const reload = vi.fn()

    setupPwaUpdates(reload)
    loadHandler(add)()
    changeHandler(sw)()

    expect(sw.register).toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('ничего не делает без serviceWorker и переживает ошибку регистрации', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const reload = vi.fn()
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
    expect(() => setupPwaUpdates(reload)).not.toThrow()
    expect(add).not.toHaveBeenCalled()

    const sw = installSw({})
    sw.register.mockRejectedValueOnce(new Error('offline'))
    setupPwaUpdates(reload)
    await expect(Promise.resolve(loadHandler(add)())).resolves.toBeUndefined()
  })
})
