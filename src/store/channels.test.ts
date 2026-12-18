import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel } from '../api/types'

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

const CH_CACHE = 'zala-web.cache.channels.v2'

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

async function loadStore() {
  vi.resetModules()
  return import('./channels')
}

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
})

describe('filteredChannels', () => {
  const channels: Channel[] = [
    makeChannel('1', { name: 'Беларусь 1', subjects: ['Общедоступный пакет', 'HD'], hd: true }),
    makeChannel('2', { name: 'Кино', subjects: ['Кино'] }),
    makeChannel('3', { name: 'Спорт 1', subjects: ['Спорт'], hd: true }),
  ]
  const state = { channels, activeCategory: 'Все', search: '' }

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

  it('поиск нечувствителен к регистру', async () => {
    const { filteredChannels } = await loadStore()
    expect(filteredChannels({ ...state, search: 'спорт' }, []).map((c) => c.name)).toEqual(['Спорт 1'])
  })
})
