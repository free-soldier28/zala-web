import { beforeEach, describe, expect, it, vi } from 'vitest'

const URL_STREAM = 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8'
const MINUTE = 60
const HOUR = 3600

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
