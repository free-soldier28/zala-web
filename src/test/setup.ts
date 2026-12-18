/**
 * Минимальные браузерные шимы для тестов в node-окружении:
 * приложение пишет в localStorage и вызывает window.setTimeout/clearTimeout.
 */
const values = new Map<string, string>()

// язык интерфейса при первом заходе определяется по navigator.language;
// в Node он зависит от локали машины — фиксируем русский, чтобы тесты были предсказуемы
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'ru-RU' },
  configurable: true,
  writable: true,
})

const localStorageShim: Storage = {
  get length() { return values.size },
  clear: () => values.clear(),
  getItem: (key: string) => (values.has(key) ? values.get(key)! : null),
  key: (index: number) => [...values.keys()][index] ?? null,
  removeItem: (key: string) => { values.delete(key) },
  setItem: (key: string, value: string) => { values.set(key, String(value)) },
}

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

export function resetStorage(): void {
  values.clear()
}
