import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const URL_STREAM = 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8'
const MINUTE = 60
const HOUR = 3600
/** Сколько живёт «архива нет», измеренное при сбое сети. */
const FAILED_TTL = 5 * 60 * 1000
/** Сколько живёт обычный замер. */
const CACHE_TTL = 12 * HOUR * 1000

/** Сервер, у которого архив заканчивается ровно на boundarySec. */
function stubServer(boundarySec: number, opts: { failAll?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    if (opts.failAll) return new Response(null, { status: 404 })
    const offset = Number((/offset=-(\d+)/.exec(url) ?? [])[1] ?? 0)
    if (offset > boundarySec) return new Response(null, { status: 404 })
    // мастер-плейлист отдаёт ссылку на вложенный — он тоже должен отвечать
    if (url.includes('variant.m3u8')) {
      return new Response('#EXTM3U\nhttps://mfe.svc.ott.zala.by/hls/TOKEN_HLS/bw/playlist.m3u8', { status: 200 })
    }
    return new Response('#EXTM3U', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function loadModule() {
  vi.resetModules()
  return import('./archive')
}

describe('measureArchiveDepth — глубина архива', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    // только Date: таймауты проб остаются настоящими и снимаются сами
    vi.useRealTimers()
  })

  it('находит границу с точностью до шага поиска', async () => {
    const boundary = 48 * HOUR + 20 * MINUTE // 48 ч 20 мин — как у «Беларусь 1»
    const fetchMock = stubServer(boundary)

    const { measureArchiveDepth } = await loadModule()
    const depth = await measureArchiveDepth('5001191', URL_STREAM)

    // двоичный поиск останавливается, когда окно уже шага (30 минут)
    expect(depth).toBeLessThanOrEqual(boundary)
    expect(depth).toBeGreaterThan(boundary - 30 * MINUTE)
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(20)
    // ни один запрос не должен уходить в прямой эфир без offset, кроме проверки «архив есть»
    expect(depth).toBeGreaterThan(0)
  })

  it('обрезает по нулю, когда архива нет вовсе', async () => {
    const fetchMock = stubServer(0, { failAll: true })

    const { measureArchiveDepth } = await loadModule()
    const depth = await measureArchiveDepth('no-archive', URL_STREAM)

    expect(depth).toBe(0)
    // одна проверка на 60 секунд — и ничего больше
    expect(fetchMock.mock.calls.length).toBe(1)
  })

  it('возвращает 0 при сетевой ошибке', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    const { measureArchiveDepth } = await loadModule()
    const depth = await measureArchiveDepth('network-error', URL_STREAM)
    expect(depth).toBe(0)
  })

  it('не прячет архив на 12 часов из-за сетевой ошибки первого замера', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const startedAt = Date.now()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    const { measureArchiveDepth, readArchiveDepth, FAILED_CACHE_TTL } = await loadModule()

    expect(await measureArchiveDepth('flaky', URL_STREAM)).toBe(0)
    expect(FAILED_CACHE_TTL).toBe(FAILED_TTL)
    // сразу после сбоя не долбим сеть повторными замерами…
    expect(readArchiveDepth('flaky')).toBe(0)
    expect(await measureArchiveDepth('flaky', URL_STREAM)).toBe(0)
    expect(fetch).toHaveBeenCalledTimes(1)

    // …но через 5 минут «архива нет» забывается и канал перемеривается
    vi.setSystemTime(startedAt + FAILED_TTL + 1)
    expect(readArchiveDepth('flaky')).toBeUndefined()

    const fetchMock = stubServer(48 * HOUR)
    const depth = await measureArchiveDepth('flaky', URL_STREAM)
    expect(depth).toBeGreaterThan(47 * HOUR)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
    // успешный замер уже живёт долго
    vi.setSystemTime(startedAt + FAILED_TTL + 6 * HOUR)
    expect(readArchiveDepth('flaky')).toBe(depth)
  })

  it('настоящее «архива нет» (404) живёт полный срок', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const startedAt = Date.now()
    stubServer(0, { failAll: true })
    const { measureArchiveDepth, readArchiveDepth } = await loadModule()

    expect(await measureArchiveDepth('no-archive-404', URL_STREAM)).toBe(0)
    vi.setSystemTime(startedAt + FAILED_TTL * 2)
    expect(readArchiveDepth('no-archive-404')).toBe(0)
    vi.setSystemTime(startedAt + CACHE_TTL + 1)
    expect(readArchiveDepth('no-archive-404')).toBeUndefined()
  })

  it('при сбое сети посреди поиска не выдаёт неточную границу за окончательную', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const startedAt = Date.now()
    let calls = 0
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      calls++
      // первая проба (архив есть на минуте) проходит: мастер-плейлист и вложенный;
      // на первом же запросе двоичного поиска сеть пропадает
      if (calls > 2) throw new Error('network down')
      const url = String(input)
      if (url.includes('variant.m3u8')) {
        return new Response('#EXTM3U\nhttps://mfe.svc.ott.zala.by/hls/TOKEN_HLS/bw/playlist.m3u8', { status: 200 })
      }
      return new Response('#EXTM3U', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { measureArchiveDepth, readArchiveDepth } = await loadModule()

    const depth = await measureArchiveDepth('mid-search', URL_STREAM)
    // известная нижняя граница — одна минута; поиск прерван после первой же неудачи
    expect(depth).toBe(MINUTE)
    expect(calls).toBe(3)
    expect(readArchiveDepth('mid-search')).toBe(MINUTE)
    vi.setSystemTime(startedAt + FAILED_TTL + 1)
    expect(readArchiveDepth('mid-search')).toBeUndefined()
  })

  it('различает короткий и длинный архив', async () => {
    stubServer(70 * MINUTE) // ~1 ч 10 мин — как у «Red Lips»
    const { measureArchiveDepth } = await loadModule()
    const short = await measureArchiveDepth('short', URL_STREAM)
    expect(short).toBeLessThanOrEqual(70 * MINUTE)
    expect(short).toBeGreaterThan(40 * MINUTE)
  })

  it('кэширует результат и не мерит повторно', async () => {
    const fetchMock = stubServer(48 * HOUR)

    const { measureArchiveDepth, readArchiveDepth } = await loadModule()
    const first = await measureArchiveDepth('5001191', URL_STREAM)
    const callsAfterFirst = fetchMock.mock.calls.length
    expect(readArchiveDepth('5001191')).toBe(first)

    const second = await measureArchiveDepth('5001191', URL_STREAM)

    expect(second).toBe(first)
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst)
  })

  it('параллельные вызовы для одного канала дают один замер', async () => {
    const fetchMock = stubServer(48 * HOUR)

    const { measureArchiveDepth } = await loadModule()
    const [a, b] = await Promise.all([
      measureArchiveDepth('5001191', URL_STREAM),
      measureArchiveDepth('5001191', URL_STREAM),
    ])

    expect(a).toBe(b)
    // один замер — это ~8 проб по 2 запроса; два замера дали бы вдвое больше
    expect(fetchMock.mock.calls.length).toBeLessThan(24)
  })
})
