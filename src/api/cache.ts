/**
 * Небольшой localStorage-кэш для ответов публичного OTT API.
 * Задача — не ждать сеть при повторном заходе: каналы и программа
 * показываются из кэша мгновенно, а свежие данные подтягиваются в фоне.
 */
export const CACHE_NS = 'zala-web.cache.'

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
    const raw = s.getItem(CACHE_NS + key)
    if (!raw) return undefined
    const env = JSON.parse(raw) as Envelope<T>
    if (!env || typeof env.at !== 'number') return undefined
    if (maxAgeMs !== Infinity && Date.now() - env.at > maxAgeMs) {
      s.removeItem(CACHE_NS + key)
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
    const raw = s.getItem(CACHE_NS + key)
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
  const raw = JSON.stringify({ at: Date.now(), v: value } satisfies Envelope<unknown>)
  if (put(s, key, raw)) { keepBudget(s); return }
  // места не хватило — освобождаем и пробуем ещё раз
  if (evict?.()) { put(s, key, raw); keepBudget(s) }
}

/** Кэш не должен съедать всё место в хранилище: за его пределами некуда
 *  писать избранному, последнему каналу и прочим мелким настройкам. */
const CACHE_BUDGET_CHARS = 2_000_000

/** Убирает одну «жертву» (кэш другого языка); false — жертв больше нет. */
let evict: (() => boolean) | null = null

/** Стор каналов сообщает, чем можно пожертвовать при переполнении. */
export function setCacheEvictor(fn: (() => boolean) | null): void {
  evict = fn
}

function put(s: Storage, key: string, raw: string): boolean {
  try {
    s.setItem(CACHE_NS + key, raw)
    return true
  } catch {
    return false // переполнение квоты — не ошибка, просто кэш не работает
  }
}

/** Сколько места занимают все записи кэша (хранилище считает символами). */
function usedChars(s: Storage): number {
  let total = 0
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i)
    if (!key || !key.startsWith(CACHE_NS)) continue
    total += key.length + (s.getItem(key)?.length ?? 0)
  }
  return total
}

function keepBudget(s: Storage): void {
  while (usedChars(s) > CACHE_BUDGET_CHARS && evict?.()) { /* вытесняем, пока есть чем */ }
}

export function cacheDrop(key: string): void {
  const s = storage()
  if (!s) return
  try { s.removeItem(CACHE_NS + key) } catch { /* игнорируем */ }
}

/**
 * Ключ кэша переименовали (например, добавили язык), а данные те же:
 * переносим запись на новое имя, не заставляя качать заново.
 * Метка времени сохраняется — «свежесть» не сбрасывается. Если под новым
 * именем уже что-то лежит, оно новее — старую запись просто убираем.
 */
export function cacheMigrate(oldKey: string, newKey: string): boolean {
  const s = storage()
  if (!s) return false
  try {
    const raw = s.getItem(CACHE_NS + oldKey)
    if (!raw) return false
    if (!s.getItem(CACHE_NS + newKey)) s.setItem(CACHE_NS + newKey, raw)
    s.removeItem(CACHE_NS + oldKey)
    return true
  } catch {
    return false
  }
}
