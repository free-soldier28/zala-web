/**
 * Небольшой localStorage-кэш для ответов публичного OTT API.
 * Задача — не ждать сеть при повторном заходе: каналы и программа
 * показываются из кэша мгновенно, а свежие данные подтягиваются в фоне.
 */
const NS = 'zala-web.cache.'

interface Envelope<T> {
  at: number
  v: T
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null // приватный режим / запрет хранилища
  }
}

export function cacheRead<T>(key: string, maxAgeMs: number): T | undefined {
  const s = storage()
  if (!s) return undefined
  try {
    const raw = s.getItem(NS + key)
    if (!raw) return undefined
    const env = JSON.parse(raw) as Envelope<T>
    if (!env || typeof env.at !== 'number') return undefined
    if (maxAgeMs !== Infinity && Date.now() - env.at > maxAgeMs) {
      s.removeItem(NS + key)
      return undefined
    }
    return env.v
  } catch {
    return undefined
  }
}

export function cacheAge(key: string): number {
  const s = storage()
  if (!s) return Infinity
  try {
    const raw = s.getItem(NS + key)
    if (!raw) return Infinity
    const env = JSON.parse(raw) as Envelope<unknown>
    return typeof env?.at === 'number' ? Date.now() - env.at : Infinity
  } catch {
    return Infinity
  }
}

export function cacheWrite(key: string, value: unknown): void {
  const s = storage()
  if (!s) return
  try {
    s.setItem(NS + key, JSON.stringify({ at: Date.now(), v: value } satisfies Envelope<unknown>))
  } catch {
    // переполнение квоты — кэш не работает, приложение продолжает жить
  }
}

export function cacheDrop(key: string): void {
  const s = storage()
  if (!s) return
  try { s.removeItem(NS + key) } catch { /* игнорируем */ }
}
