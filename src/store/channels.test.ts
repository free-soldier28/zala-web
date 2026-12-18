import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, EpgDay } from '../api/types'

const apiMock = vi.hoisted(() => ({
  getChannels: vi.fn(),
  getCategories: vi.fn(async () => ['Все']),
  getEpgForDay: vi.fn(),
  getEpgRange: vi.fn(),
}))

vi.mock('../api', () => ({
  getApiMode: () => 'real',
  setApiMode: () => { /* noop */ },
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
})
