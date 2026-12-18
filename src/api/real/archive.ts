import { cacheRead, cacheWrite } from '../cache'

/**
 * Глубина архива (timeshift) у ZALA разная по каналам и в данных канала её нет.
 * Единственный способ узнать — измерить: поток с offset=-N за пределами архива
 * отвечает 404. Двоичный поиск по границе даёт точность ~30 минут за 6–8 запросов;
 * результат кэшируется, поэтому замер происходит один раз на канал.
 */
const CACHE_KEY = 'archive.v1'
const CACHE_TTL = 12 * 60 * 60 * 1000
/** Верхняя граница поиска: глубже 50 часов архива не встречалось. */
const MAX_MINUTES = 50 * 60
const STEP_MINUTES = 30
const PROBE_TIMEOUT_MS = 6000

type DepthCache = Record<string, { at: number; sec: number }>

const inflight = new Map<string, Promise<number>>()

function readCache(): DepthCache {
  return cacheRead<DepthCache>(CACHE_KEY, Infinity) ?? {}
}

function writeCache(next: DepthCache): void {
  cacheWrite(CACHE_KEY, next)
}

/** Глубина из кэша, если она ещё свежая (для мгновенного старта без замера). */
export function readArchiveDepth(channelId: string): number | undefined {
  const entry = readCache()[channelId]
  if (!entry) return undefined
  if (Date.now() - entry.at > CACHE_TTL) return undefined
  return entry.sec
}

/** Отдаёт плейлист архива на такую глубину? */
async function probe(streamUrl: string, offsetSec: number): Promise<boolean> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  const url = `${streamUrl}${streamUrl.includes('?') ? '&' : '?'}offset=-${offsetSec}`
  try {
    const master = await fetch(url, { credentials: 'omit', signal: controller.signal })
    if (!master.ok) return false
    // вариант может отдаться, а вложенный плейлист — нет: проверяем и его
    const text = await master.text()
    const sub = text.split('\n').map((s) => s.trim()).find((s) => s && !s.startsWith('#'))
    if (!sub) return false
    const res = await fetch(new URL(sub, url).href, { credentials: 'omit', signal: controller.signal })
    return res.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

/** Глубина архива канала в секундах (0 — архива нет). */
export function measureArchiveDepth(channelId: string, streamUrl: string): Promise<number> {
  const cached = readArchiveDepth(channelId)
  if (cached !== undefined) return Promise.resolve(cached)

  const running = inflight.get(channelId)
  if (running) return running

  const task = (async () => {
    // архива нет вовсе — не ищем границу
    if (!(await probe(streamUrl, 60))) return 0

    let lo = 1 // минута: архив точно есть
    let hi = MAX_MINUTES
    while (hi - lo > STEP_MINUTES) {
      const mid = Math.round((lo + hi) / 2)
      if (await probe(streamUrl, mid * 60)) lo = mid
      else hi = mid
    }
    return lo * 60
  })()
    .then((sec) => {
      writeCache({ ...readCache(), [channelId]: { at: Date.now(), sec } })
      return sec
    })
    .finally(() => { inflight.delete(channelId) })

  inflight.set(channelId, task)
  return task
}
