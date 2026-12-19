import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, EpgDay } from '../api/types'

const apiMock = vi.hoisted(() => ({
  getChannels: vi.fn(),
  getCategories: vi.fn(async () => ['Все']),
  getEpgForDay: vi.fn(),
  getEpgRange: vi.fn(),
  setApiMode: vi.fn(),
}))

vi.mock('../api', () => ({
  getApiMode: () => 'real',
  setApiMode: apiMock.setApiMode,
  api: apiMock,
}))

const LEGACY_CH_CACHE = 'zala-web.cache.channels.v2'
const CH_CACHE = `${LEGACY_CH_CACHE}:ru`
const LANG_KEY = 'zala-web.lang'

function makeChannel(id: string, overrides: Partial<Channel> = {}): Channel {
  return {
    id,
    number: 1,
    name: id.toUpperCase(),
    category: 'Общедоступный пакет',
    genre: 'Общедоступный пакет',
    hd: false,
    colorSeed: '#888888',
    streamUrl: `https://example.com/${id}.m3u8`,
    ...overrides,
  }
}

const realChannel = (id: string, overrides: Partial<Channel> = {}) => makeChannel(id, { source: 'real', ...overrides })
// демо-каналы приходят без поля source
const demoChannel = (id: string) => makeChannel(id)

const day = (channelId: string, title: string): EpgDay => ({
  channelId,
  dateStart: new Date(2026, 11, 19).getTime(),
  programmes: [{ id: 'p1', channelId, title, genre: 'Общие', start: Date.now() - 60_000, stop: Date.now() + 3_600_000 }],
})

/** Даём микрозадачам и таймерам магазина выполниться. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

async function loadStore() {
  vi.resetModules()
  return import('./channels')
}

/** useLang из того же экземпляра модуля, что и у загруженного магазина. */
const loadLang = () => import('../i18n')

describe('useChannels — кэш и фолбэк', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('демо-фолбэк не затирает реальные каналы, если сеть отвалилась', async () => {
    const cached = [realChannel('real-1'), realChannel('real-2')]
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: Date.now(), v: { channels: cached, categories: ['Все'] } }))
    apiMock.getChannels.mockResolvedValue([demoChannel('demo-1'), demoChannel('demo-2')])

    const { useChannels } = await loadStore()
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['real-1', 'real-2'])

    await useChannels.getState().refresh()

    // реальные каналы на месте, демо в кэш не записалось
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['real-1', 'real-2'])
    expect(useChannels.getState().actualSource).toBe('real')
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.channels[0].source).toBe('real')
  })

  it('кэш с демо-каналами игнорируется при старте', async () => {
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: Date.now(), v: { channels: [demoChannel('demo-1')], categories: ['Все'] } }))

    const { useChannels } = await loadStore()

    expect(useChannels.getState().channels).toEqual([])
    expect(useChannels.getState().actualSource).toBeNull()
  })

  it('реальные каналы обновляются и попадают в кэш', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('fresh-1')])
    const { useChannels } = await loadStore()

    await useChannels.getState().refresh()

    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['fresh-1'])
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.channels[0].id).toBe('fresh-1')
  })

  it('пустой ответ API не трогает текущие каналы', async () => {
    apiMock.getChannels.mockResolvedValue([])
    const { useChannels } = await loadStore()
    useChannels.setState({ channels: [realChannel('keep')] })

    await useChannels.getState().refresh()

    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['keep'])
  })

  it('старый кэш без языка переносится на русский ключ', async () => {
    const old = { channels: [realChannel('old-1')], categories: ['Все'] }
    localStorage.setItem(LEGACY_CH_CACHE, JSON.stringify({ at: Date.now(), v: old }))

    const { useChannels } = await loadStore()

    // каналы видны сразу, сеть не ждём
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['old-1'])
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.channels[0].id).toBe('old-1')
    expect(localStorage.getItem(LEGACY_CH_CACHE)).toBeNull()
  })

  it('каналы, закэшированные на другом языке, не подставываются', async () => {
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: Date.now(), v: { channels: [realChannel('ru-1')], categories: ['Все'] } }))
    localStorage.setItem(LANG_KEY, 'en')

    const { useChannels } = await loadStore()

    expect(useChannels.getState().channels).toEqual([])
    expect(useChannels.getState().activeCategory).toBe('All')
  })
})

describe('useChannels — смена языка', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('заново грузит каналы на новом языке, а программу сбрасывает', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    apiMock.getCategories.mockResolvedValue(['Все', 'Избранное', 'Кино'])
    const { useChannels } = await loadStore()
    const { useLang } = await loadLang()
    await useChannels.getState().refresh()
    useChannels.setState({
      epgByChannelDate: new Map([['ch-1|2026-12-19', day('ch-1', 'Утро')]]),
      activeCategory: 'Кино',
    })

    apiMock.getChannels.mockResolvedValue([realChannel('ch-1', { category: 'Basic', subjects: ['Basic'] })])
    apiMock.getCategories.mockResolvedValue(['All', 'Favorites', 'Movies'])
    useLang.getState().setLang('en')
    await flush()

    const state = useChannels.getState()
    expect(state.channels[0].category).toBe('Basic')
    expect(state.categories).toEqual(['All', 'Favorites', 'Movies'])
    // название категории изменилось — сбрасываем фильтр на «Все»
    expect(state.activeCategory).toBe('All')
    // программа пришла на русском — она больше не подходит
    expect(state.epgByChannelDate.size).toBe(0)

    // у каждого языка свой кэш
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.categories).toEqual(['Все', 'Избранное', 'Кино'])
    expect(JSON.parse(localStorage.getItem('zala-web.cache.channels.v2:en')!).v.categories).toEqual(['All', 'Favorites', 'Movies'])
  })

  it('старый русский кэш не остаётся мусором, если старт был на другом языке', async () => {
    const old = { channels: [realChannel('old-1')], categories: ['Все'] }
    localStorage.setItem(LEGACY_CH_CACHE, JSON.stringify({ at: Date.now(), v: old }))
    localStorage.setItem(LANG_KEY, 'en')
    apiMock.getChannels.mockResolvedValue([])
    const { useChannels } = await loadStore()
    const { useLang } = await loadLang()
    expect(useChannels.getState().channels).toEqual([])

    useLang.getState().setLang('ru')
    await flush()

    expect(localStorage.getItem(LEGACY_CH_CACHE)).toBeNull()
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.channels[0].id).toBe('old-1')
  })

  it('кэши ранних версий удаляются при старте', async () => {
    localStorage.setItem('zala-web.cache.channels.v1', '{}')
    localStorage.setItem('zala-web.cache.epg.v1', '{}')

    await loadStore()

    expect(localStorage.getItem('zala-web.cache.channels.v1')).toBeNull()
    expect(localStorage.getItem('zala-web.cache.epg.v1')).toBeNull()
  })

  it('кэш не съедает всё место: вытесняются кэши других языков, начиная с большого', async () => {
    localStorage.setItem(LANG_KEY, 'be')
    await loadStore()
    const { cacheWrite } = await import('../api/cache')
    const entry = (lang: string) => `zala-web.cache.genres.v1:${lang}`

    // вместе больше бюджета (2 млн символов): свыше 550 тыс. символов лишние
    cacheWrite('genres.v1:be', 'б'.repeat(1_900_000))
    cacheWrite('genres.v1:ru', 'x'.repeat(400_000))
    cacheWrite('genres.v1:en', 'y'.repeat(400_000))

    // двух чужих языков хватило, чтобы вернуться в бюджет
    expect(localStorage.getItem(entry('ru'))).toBeNull()
    expect(localStorage.getItem(entry('en'))).toBeNull()
    // а текущий язык остаётся цел
    expect(localStorage.getItem(entry('be'))).not.toBeNull()
  })

  it('ответ программы, начатый на прошлом языке, отбрасывается', async () => {
    let resolveEpg!: (d: EpgDay) => void
    apiMock.getEpgForDay.mockImplementation(() => new Promise<EpgDay>((resolve) => { resolveEpg = resolve }))
    apiMock.getChannels.mockResolvedValue([])
    const { useChannels } = await loadStore()
    const { useLang } = await loadLang()

    useChannels.getState().ensureEpg(realChannel('ch-1'), new Date(2026, 11, 19))
    useLang.getState().setLang('be')
    resolveEpg(day('ch-1', 'Утро'))
    await flush()

    expect(useChannels.getState().epgByChannelDate.size).toBe(0)
  })

  it('завершившийся запрос прошлого языка не мешает новому запросу того же дня', async () => {
    const resolvers: Array<(d: EpgDay) => void> = []
    apiMock.getEpgForDay.mockImplementation(() => new Promise<EpgDay>((resolve) => { resolvers.push(resolve) }))
    apiMock.getChannels.mockResolvedValue([])
    const { useChannels } = await loadStore()
    const { useLang } = await loadLang()
    const ch = realChannel('ch-1')
    const date = new Date(2026, 11, 19)

    useChannels.getState().ensureEpg(ch, date)
    useLang.getState().setLang('en')
    useChannels.getState().ensureEpg(ch, date)
    expect(resolvers).toHaveLength(2)

    // пришёл ответ на русском — он устарел, но не должен снимать метку «в полёте» с английского
    resolvers[0](day('ch-1', 'Утро'))
    await flush()
    useChannels.getState().ensureEpg(ch, date)

    expect(resolvers).toHaveLength(2)
    expect(useChannels.getState().epgByChannelDate.size).toBe(0)
  })

  it('сбрасывает фильтр, если выбранной категории нет в новом списке', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    apiMock.getCategories.mockResolvedValue(['Все', 'Избранное', 'HD'])
    const { useChannels } = await loadStore()
    useChannels.setState({ activeCategory: 'Кино' })

    await useChannels.getState().refresh()

    expect(useChannels.getState().activeCategory).toBe('Все')
  })
})

describe('useChannels — программа (EPG)', () => {
  const date = new Date(2026, 11, 19)
  const epgCache = () => localStorage.getItem('zala-web.cache.epg.v2:ru')

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    apiMock.getChannels.mockReset()
    apiMock.getCategories.mockReset()
    apiMock.getCategories.mockResolvedValue(['Все'])
    apiMock.getEpgForDay.mockReset()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('ensureEpg грузит день один раз, кладёт в состояние и в кэш', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    apiMock.getEpgForDay.mockResolvedValue(day('ch-1', 'Утро'))
    const { useChannels, epgKeyFor } = await loadStore()
    await useChannels.getState().refresh()
    const ch = realChannel('ch-1')
    const key = epgKeyFor('ch-1', date)

    expect(useChannels.getState().ensureEpg(ch, date)).toBeUndefined()
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(1)
    expect(apiMock.getEpgForDay).toHaveBeenCalledWith(ch, date)

    await vi.advanceTimersByTimeAsync(0)
    expect(useChannels.getState().epgByChannelDate.get(key)?.programmes[0].title).toBe('Утро')
    expect(useChannels.getState().epgSettled.has(key)).toBe(true)

    // повторный запрос того же дня берётся из состояния, без сети
    expect(useChannels.getState().ensureEpg(ch, date)?.programmes[0].title).toBe('Утро')
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(1)

    // программа сохраняется в кэш после короткой задержки
    await vi.advanceTimersByTimeAsync(700)
    const cached = JSON.parse(epgCache()!)
    expect(cached.v[key].day.programmes[0].title).toBe('Утро')
  })

  it('повторный вызов во время загрузки не шлёт второй запрос', async () => {
    let resolveEpg!: (d: EpgDay) => void
    apiMock.getEpgForDay.mockImplementation(() => new Promise<EpgDay>((resolve) => { resolveEpg = resolve }))
    const { useChannels, epgKeyFor } = await loadStore()
    const ch = realChannel('ch-1')

    useChannels.getState().ensureEpg(ch, date)
    useChannels.getState().ensureEpg(ch, date)
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(1)

    resolveEpg(day('ch-1', 'Утро'))
    await vi.advanceTimersByTimeAsync(0)
    expect(useChannels.getState().epgByChannelDate.has(epgKeyFor('ch-1', date))).toBe(true)
  })

  it('после трёх неудач день помечается завершённым и больше не запрашивается', async () => {
    apiMock.getEpgForDay.mockRejectedValue(new Error('boom'))
    const { useChannels, epgKeyFor } = await loadStore()
    const ch = realChannel('ch-1')
    const key = epgKeyFor('ch-1', date)

    useChannels.getState().ensureEpg(ch, date)
    await vi.advanceTimersByTimeAsync(0)
    expect(useChannels.getState().epgSettled.has(key)).toBe(false)

    useChannels.getState().ensureEpg(ch, date)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(2)
    expect(useChannels.getState().epgSettled.has(key)).toBe(false)

    useChannels.getState().ensureEpg(ch, date)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(3)
    expect(useChannels.getState().epgSettled.has(key)).toBe(true)

    // исчерпавшие попытки дни сеть больше не дёргают
    useChannels.getState().ensureEpg(ch, date)
    await vi.advanceTimersByTimeAsync(0)
    expect(apiMock.getEpgForDay).toHaveBeenCalledTimes(3)
  })

  it('ошибка запроса, начатого на прошлом языке, не помечает день завершённым', async () => {
    let rejectEpg!: (e: Error) => void
    apiMock.getEpgForDay.mockImplementation(() => new Promise<EpgDay>((_, reject) => { rejectEpg = reject }))
    apiMock.getChannels.mockResolvedValue([])
    const { useChannels, epgKeyFor } = await loadStore()
    const { useLang } = await loadLang()
    const ch = realChannel('ch-1')

    useChannels.getState().ensureEpg(ch, date)
    useLang.getState().setLang('en')
    rejectEpg(new Error('boom'))
    await vi.advanceTimersByTimeAsync(0)

    expect(useChannels.getState().epgSettled.has(epgKeyFor('ch-1', date))).toBe(false)
  })

  it('поднимает программу из кэша: свежую и прошедшие дни, отбрасывая устаревшие, пустые и битые', async () => {
    const now = Date.now()
    const mk = (id: string, title: string, start: number, stop: number): EpgDay => ({
      channelId: id,
      dateStart: start,
      programmes: [{ id: 'p1', channelId: id, title, genre: 'Общие', start, stop }],
    })
    const fresh = mk('ch-1', 'Свежая', now - 60_000, now + 3_600_000)
    const stale = mk('ch-2', 'Устаревшая', now - 60_000, now + 3_600_000)
    const past = mk('ch-3', 'Прошедшая', now - 90_000_000, now - 80_000_000)
    const empty: EpgDay = { channelId: 'ch-4', dateStart: now, programmes: [] }
    const raw = {
      'ch-1|2026-12-19': { at: now - 60_000, day: fresh },
      'ch-2|2026-12-19': { at: now - 3 * 60 * 60 * 1000, day: stale },
      'ch-3|2026-12-18': { at: now - 5 * 24 * 60 * 60 * 1000, day: past },
      'ch-4|2026-12-19': { at: now, day: empty },
      'ch-5|2026-12-19': { at: now, day: { channelId: 'ch-5', dateStart: now } },
    }
    localStorage.setItem('zala-web.cache.epg.v2:ru', JSON.stringify({ at: now, v: raw }))

    const { useChannels } = await loadStore()
    const state = useChannels.getState()

    expect([...state.epgByChannelDate.keys()].sort()).toEqual(['ch-1|2026-12-19', 'ch-3|2026-12-18'])
    // поднятые из кэша дни считаются загруженными — сеть за ними не пойдёт
    expect(state.epgSettled.has('ch-1|2026-12-19')).toBe(true)
    expect(state.epgSettled.has('ch-3|2026-12-18')).toBe(true)
    expect(state.epgSettled.has('ch-2|2026-12-19')).toBe(false)
  })

  it('программа демо-каналов в кэш не пишется', async () => {
    apiMock.getEpgForDay.mockResolvedValue(day('demo-1', 'Утро'))
    const { useChannels } = await loadStore()

    useChannels.getState().ensureEpg(demoChannel('demo-1'), date)
    await vi.advanceTimersByTimeAsync(0)
    expect(useChannels.getState().epgByChannelDate.size).toBe(1)
    await vi.advanceTimersByTimeAsync(800)

    expect(epgCache()).toBeNull()
  })

  it('несколько ответов подряд сохраняются одним таймером (debounce)', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    apiMock.getEpgForDay.mockResolvedValue(day('ch-1', 'Утро'))
    const { useChannels, epgKeyFor } = await loadStore()
    await useChannels.getState().refresh()

    useChannels.getState().ensureEpg(realChannel('ch-1'), date)
    useChannels.getState().ensureEpg(realChannel('ch-2'), date)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(699)
    expect(epgCache()).toBeNull()

    await vi.advanceTimersByTimeAsync(1)
    const cached = JSON.parse(epgCache()!)
    expect(Object.keys(cached.v).sort()).toEqual([epgKeyFor('ch-1', date), epgKeyFor('ch-2', date)].sort())
  })

  it('в кэш попадают только непустые дни и не больше 120', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    const emptyDay: EpgDay = { channelId: 'empty', dateStart: 0, programmes: [] }
    const { useChannels, epgKeyFor } = await loadStore()
    await useChannels.getState().refresh()

    const firstKey = epgKeyFor('ch-1', date)
    const initial = new Map<string, EpgDay>([[firstKey, day('ch-1', 'Первая')]])
    for (let i = 0; i < 130; i++) initial.set(`old-${i}|2026-12-19`, day(`old-${i}`, `День ${i}`))
    initial.set('empty|2026-12-19', emptyDay)
    useChannels.setState({ epgByChannelDate: initial })

    apiMock.getEpgForDay.mockResolvedValue(day('ch-2', 'Новая'))
    useChannels.getState().ensureEpg(realChannel('ch-2'), date)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(800)

    const cached = JSON.parse(epgCache()!)
    const keys = Object.keys(cached.v)
    expect(keys).toHaveLength(120)
    expect(keys).toContain(firstKey)
    expect(keys).not.toContain('empty|2026-12-19')
  })
})

describe('useChannels — загрузка, сброс и режим API', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    apiMock.getChannels.mockReset()
    apiMock.getCategories.mockReset()
    apiMock.getCategories.mockResolvedValue(['Все'])
    apiMock.getEpgForDay.mockReset()
  })

  it('load не трогает сеть, пока кэш каналов свежий', async () => {
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: Date.now(), v: { channels: [realChannel('cached-1')], categories: ['Все'] } }))
    apiMock.getChannels.mockResolvedValue([realChannel('net-1')])
    const { useChannels } = await loadStore()

    await useChannels.getState().load()

    expect(apiMock.getChannels).not.toHaveBeenCalled()
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['cached-1'])
  })

  it('load обновляет каналы, если кэш устарел', async () => {
    const old = Date.now() - 11 * 60 * 1000
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: old, v: { channels: [realChannel('cached-1')], categories: ['Все'] } }))
    apiMock.getChannels.mockResolvedValue([realChannel('net-1')])
    const { useChannels } = await loadStore()

    await useChannels.getState().load()

    expect(apiMock.getChannels).toHaveBeenCalledTimes(1)
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['net-1'])
  })

  it('load и refresh во время загрузки не запускают второй запрос', async () => {
    const { useChannels } = await loadStore()
    useChannels.setState({ loading: true })

    await useChannels.getState().load()
    expect(apiMock.getChannels).not.toHaveBeenCalled()

    await useChannels.getState().refresh()
    expect(apiMock.getChannels).not.toHaveBeenCalled()
    expect(useChannels.getState().loading).toBe(true)
  })

  it('ответ каналов, пришедший после смены языка, отбрасывается', async () => {
    const resolvers: Array<(c: Channel[]) => void> = []
    apiMock.getChannels.mockImplementation(() => new Promise<Channel[]>((resolve) => { resolvers.push(resolve) }))
    const { useChannels } = await loadStore()
    const { useLang } = await loadLang()

    const first = useChannels.getState().refresh()
    expect(resolvers).toHaveLength(1)
    useLang.getState().setLang('en')
    expect(resolvers).toHaveLength(2)

    // старый русский ответ пришёл — его выбрасываем, новый ещё грузится
    resolvers[0]([realChannel('ru-old', { category: 'Старый' })])
    await flush()
    expect(useChannels.getState().channels).toEqual([])
    expect(useChannels.getState().loading).toBe(true)

    resolvers[1]([realChannel('en-new', { category: 'New' })])
    await first
    await flush()
    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['en-new'])
    expect(useChannels.getState().loading).toBe(false)
  })

  it('демо-каналы при пустом кэше помечаются как mock и не кэшируются', async () => {
    apiMock.getChannels.mockResolvedValue([demoChannel('demo-1')])
    const { useChannels } = await loadStore()

    await useChannels.getState().refresh()

    expect(useChannels.getState().actualSource).toBe('mock')
    expect(localStorage.getItem(CH_CACHE)).toBeNull()
  })

  it('кэш каналов без списка категорий поднимается с пустыми категориями', async () => {
    localStorage.setItem(CH_CACHE, JSON.stringify({ at: Date.now(), v: { channels: [realChannel('c-1')] } }))

    const { useChannels } = await loadStore()

    expect(useChannels.getState().channels.map((c) => c.id)).toEqual(['c-1'])
    expect(useChannels.getState().categories).toEqual([])
  })

  it('reload сбрасывает кэши и программу и загружает каналы заново', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    const { useChannels } = await loadStore()
    await useChannels.getState().refresh()
    localStorage.setItem('zala-web.cache.epg.v2:ru', '{"at":1,"v":{}}')
    useChannels.setState({
      epgByChannelDate: new Map([['ch-1|2026-12-19', day('ch-1', 'Утро')]]),
      epgSettled: new Set(['ch-1|2026-12-19']),
    })

    apiMock.getChannels.mockResolvedValue([realChannel('ch-2')])
    await useChannels.getState().reload()

    const state = useChannels.getState()
    expect(state.channels.map((c) => c.id)).toEqual(['ch-2'])
    expect(state.actualSource).toBe('real')
    expect(state.epgByChannelDate.size).toBe(0)
    expect(state.epgSettled.size).toBe(0)
    expect(localStorage.getItem('zala-web.cache.epg.v2:ru')).toBeNull()
    expect(JSON.parse(localStorage.getItem(CH_CACHE)!).v.channels[0].id).toBe('ch-2')
  })

  it('toggleMode переключает режим API и перезагружает каналы', async () => {
    apiMock.getChannels.mockResolvedValue([realChannel('ch-1')])
    const { useChannels } = await loadStore()
    const { setApiMode } = await import('../api')

    await useChannels.getState().toggleMode()
    expect(setApiMode).toHaveBeenCalledWith('mock')
    expect(useChannels.getState().mode).toBe('mock')

    await useChannels.getState().toggleMode()
    expect(setApiMode).toHaveBeenCalledWith('real')
    expect(useChannels.getState().mode).toBe('real')
  })

  it('setActiveCategory и setSearch обновляют фильтры', async () => {
    const { useChannels } = await loadStore()

    useChannels.getState().setActiveCategory('Кино')
    useChannels.getState().setSearch('спорт')

    expect(useChannels.getState().activeCategory).toBe('Кино')
    expect(useChannels.getState().search).toBe('спорт')
  })

  it('при переполнении первым вытесняется самый большой чужой кэш', async () => {
    localStorage.setItem(LANG_KEY, 'be')
    await loadStore()
    const { cacheWrite } = await import('../api/cache')
    cacheWrite('genres.v1:be', 'b'.repeat(10_000))
    cacheWrite('genres.v1:ru', 'r'.repeat(1_200_000))
    cacheWrite('genres.v1:en', 'e'.repeat(1_200_000))

    // вместе с текущей записью чужие кэши превысили бюджет — вытеснена большая
    expect(localStorage.getItem('zala-web.cache.genres.v1:ru')).toBeNull()
    expect(localStorage.getItem('zala-web.cache.genres.v1:en')).not.toBeNull()
    expect(localStorage.getItem('zala-web.cache.genres.v1:be')).not.toBeNull()
  })

  it('без чужих кэшей вытеснять нечего, а ошибка доступа к хранилищу не ломает запись', async () => {    await loadStore()
    const { cacheWrite } = await import('../api/cache')
    localStorage.setItem('zala-web.favorites', '["1"]')
    localStorage.setItem('zala-web.cache.other', '{}')

    cacheWrite('genres.v1:ru', 'x'.repeat(2_100_000))
    expect(localStorage.getItem('zala-web.cache.genres.v1:ru')).not.toBeNull()

    // при вытеснении доступ к хранилищу может упасть — запись не должна срываться
    const shim = window.localStorage
    let reads = 0
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        if (reads++ === 0) return shim
        throw new Error('denied')
      },
    })
    try {
      cacheWrite('genres.v1:ru', 'x'.repeat(2_100_000))
    } finally {
      Object.defineProperty(window, 'localStorage', { value: shim, configurable: true, writable: true })
    }
    expect(shim.getItem('zala-web.cache.genres.v1:ru')).not.toBeNull()
  })
})

describe('filteredChannels', () => {
  const channels: Channel[] = [
    makeChannel('1', { name: 'Беларусь 1', subjects: ['Общедоступный пакет', 'HD'], hd: true }),
    makeChannel('2', { name: 'Кино', subjects: ['Кино'] }),
    makeChannel('3', { name: 'Спорт 1', subjects: ['Спорт'], hd: true }),
  ]
  const state = { channels, activeCategory: 'Все', search: '' }

  beforeEach(() => {
    localStorage.clear()
  })

  it('"Все" показывает всё', async () => {
    const { filteredChannels } = await loadStore()
    expect(filteredChannels(state, [])).toHaveLength(3)
  })

  it('категория ищется в subjects канала', async () => {
    const { filteredChannels } = await loadStore()
    expect(filteredChannels({ ...state, activeCategory: 'Кино' }, []).map((c) => c.name)).toEqual(['Кино'])
    expect(filteredChannels({ ...state, activeCategory: 'Спорт' }, []).map((c) => c.name)).toEqual(['Спорт 1'])
  })

  it('HD и Избранное', async () => {
    const { filteredChannels } = await loadStore()
    expect(filteredChannels({ ...state, activeCategory: 'HD' }, []).map((c) => c.name)).toEqual(['Беларусь 1', 'Спорт 1'])
    expect(filteredChannels({ ...state, activeCategory: 'Избранное' }, ['2']).map((c) => c.name)).toEqual(['Кино'])
  })

  it('служебные категории называются на языке интерфейса', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    const { filteredChannels } = await loadStore()

    expect(filteredChannels({ ...state, activeCategory: 'All' }, [])).toHaveLength(3)
    expect(filteredChannels({ ...state, activeCategory: 'Favorites' }, ['2']).map((c) => c.name)).toEqual(['Кино'])
  })

  it('поиск нечувствителен к регистру', async () => {
    const { filteredChannels } = await loadStore()
    expect(filteredChannels({ ...state, search: 'спорт' }, []).map((c) => c.name)).toEqual(['Спорт 1'])
  })

  it('категория ищется по полю category, если subjects нет', async () => {
    const { filteredChannels } = await loadStore()
    const st = { channels: [makeChannel('m', { category: 'Кино' })], activeCategory: 'Все', search: '' }

    expect(filteredChannels({ ...st, activeCategory: 'Кино' }, []).map((c) => c.id)).toEqual(['m'])
    expect(filteredChannels({ ...st, activeCategory: 'Спорт' }, [])).toEqual([])
  })
})
