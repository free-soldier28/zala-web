/**
 * Настройки подключения ZALA-плеера к серверу управления (Алиса/API).
 * Хранятся в localStorage; можно задать ссылкой:
 *   https://.../zala-web/?control=https://control.example.com&token=<tv-токен>
 */

export interface ControlConfig {
  /** базовый адрес сервера, без хвостового слэша */
  url: string
  /** токен устройства со скоупом zala:device */
  token: string
}

export const CONTROL_URL_KEY = 'zala-web.control.url'
export const CONTROL_TOKEN_KEY = 'zala-web.control.token'

/** Привести адрес сервера к виду https://host[:port][/path] или вернуть null. */
export function normalizeControlUrl(raw: string): string | null {
  const value = String(raw ?? '').trim()
  if (!value) return null
  try {
    const u = new URL(value)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname) return null
    const path = u.pathname.replace(/\/+$/, '')
    return `${u.origin}${path}`
  } catch {
    return null
  }
}

export function loadControlConfig(): ControlConfig | null {
  try {
    const url = normalizeControlUrl(localStorage.getItem(CONTROL_URL_KEY) ?? '')
    const token = (localStorage.getItem(CONTROL_TOKEN_KEY) ?? '').trim()
    if (!url || !token) return null
    return { url, token }
  } catch {
    return null
  }
}

export function saveControlConfig(config: ControlConfig): boolean {
  const url = normalizeControlUrl(config.url)
  const token = String(config.token ?? '').trim()
  if (!url || !token) return false
  try {
    localStorage.setItem(CONTROL_URL_KEY, url)
    localStorage.setItem(CONTROL_TOKEN_KEY, token)
    return true
  } catch {
    return false
  }
}

export function clearControlConfig(): void {
  try {
    localStorage.removeItem(CONTROL_URL_KEY)
    localStorage.removeItem(CONTROL_TOKEN_KEY)
  } catch { /* приватный режим */ }
}

/**
 * Разобрать параметры ссылки подключения (?control=...&token=...).
 * Возвращает настройки и query без этих параметров (чтобы токен не остался в адресной строке).
 */
export function parseControlProvisioning(search: string): { config: ControlConfig | null; cleanSearch: string } {
  const params = new URLSearchParams(search)
  const had = params.has('control') || params.has('token')
  const rawUrl = params.get('control') ?? ''
  const rawToken = (params.get('token') ?? '').trim()
  params.delete('control')
  params.delete('token')
  const rest = params.toString()
  const cleanSearch = rest ? `?${rest}` : ''
  if (!had) return { config: null, cleanSearch }
  const url = normalizeControlUrl(rawUrl)
  if (!url || !rawToken) return { config: null, cleanSearch }
  return { config: { url, token: rawToken }, cleanSearch }
}

/** Сохранить настройки из адресной строки и убрать токен из URL. */
export function provisionControlFromLocation(): boolean {
  if (typeof window === 'undefined' || !window.location) return false
  const { config, cleanSearch } = parseControlProvisioning(window.location.search ?? '')
  if (config) saveControlConfig(config)
  if ((window.location.search ?? '') !== cleanSearch && window.history?.replaceState) {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${cleanSearch}${window.location.hash ?? ''}`)
    } catch { /* история недоступна */ }
  }
  return Boolean(config)
}
