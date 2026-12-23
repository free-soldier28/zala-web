/**
 * Минимальные браузерные шимы для тестов в node-окружении:
 * приложение пишет в localStorage и вызывает window.setTimeout/clearTimeout.
 * В jsdom-тестах (заголовок `@vitest-environment jsdom`) окно уже настоящее,
 * поэтому его не подменяем, а только добавляем недостающие API.
 */
const values = new Map<string, string>()
const isDom = typeof document !== 'undefined'

const localStorageShim: Storage = {
  get length() { return values.size },
  clear: () => values.clear(),
  getItem: (key: string) => (values.has(key) ? values.get(key)! : null),
  key: (index: number) => [...values.keys()][index] ?? null,
  removeItem: (key: string) => { values.delete(key) },
  setItem: (key: string, value: string) => { values.set(key, String(value)) },
}

if (!isDom) {
  // язык интерфейса при первом заходе определяется по navigator.language;
  // в Node он зависит от локали машины — фиксируем русский, чтобы тесты были предсказуемы
  Object.defineProperty(globalThis, 'navigator', {
    value: { language: 'ru-RU' },
    configurable: true,
    writable: true,
  })

  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageShim,
    configurable: true,
    writable: true,
  })

  // части кода обращаются к хранилищу через window.localStorage
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: localStorageShim,
      setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
      clearTimeout: (id: ReturnType<typeof setTimeout> | undefined) => clearTimeout(id),
      setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
      clearInterval: (id: ReturnType<typeof setInterval> | undefined) => clearInterval(id),
    },
    configurable: true,
    writable: true,
  })
} else {
  Object.defineProperty(window.navigator, 'language', { value: 'ru-RU', configurable: true })
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return false },
    }) as MediaQueryList
  }
  if (typeof window.requestAnimationFrame !== 'function') {
    window.requestAnimationFrame = (cb: FrameRequestCallback) => window.setTimeout(() => cb(Date.now()), 16)
    window.cancelAnimationFrame = (id: number) => window.clearTimeout(id)
  }
  if (typeof window.ResizeObserver !== 'function') {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  }
  if (typeof window.IntersectionObserver !== 'function') {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return [] }
    } as unknown as typeof IntersectionObserver
  }
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = () => {}
  }
  if (typeof Element.prototype.animate !== 'function') {
    Element.prototype.animate = (() => ({
      cancel() {}, finish() {}, play() {}, pause() {},
      addEventListener() {}, removeEventListener() {},
      finished: Promise.resolve(),
    })) as unknown as typeof Element.prototype.animate
  }
  // jsdom не реализует воспроизведение медиа
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    value: () => Promise.resolve(),
    configurable: true,
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    value: () => {},
    configurable: true,
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'load', {
    value: () => {},
    configurable: true,
  })
  Object.defineProperty(document, 'fullscreenElement', {
    value: null,
    configurable: true,
  })
  document.exitFullscreen = () => Promise.resolve()
  document.documentElement.requestFullscreen = () => Promise.resolve()
}

export function resetStorage(): void {
  if (isDom) localStorage.clear()
  else values.clear()
}
