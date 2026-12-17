import { create } from 'zustand'
import { api, getApiMode, setApiMode, type ApiMode, type Channel, type EpgDay } from '../api'

interface ChannelsState {
  channels: Channel[]
  categories: string[]
  activeCategory: string
  search: string
  loading: boolean
  mode: ApiMode
  /** откуда фактически пришли каналы */
  actualSource: 'mock' | 'real' | null
  epgByChannelDate: Map<string, EpgDay>
  load(): Promise<void>
  reload(): Promise<void>
  toggleMode(): Promise<void>
  setActiveCategory(cat: string): void
  setSearch(q: string): void
  /** Возвращает EPG канала на дату; подгружает, если ещё нет. */
  ensureEpg(channel: Channel, date: Date): EpgDay | undefined
}

const dayKey = (channelId: string, d: Date) =>
  `${channelId}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Защита от дублей: пока запрос в полёте, повторно не запускаем. */
const inFlight = new Set<string>()

export const useChannels = create<ChannelsState>((set, get) => ({
  channels: [],
  categories: [],
  activeCategory: 'Все',
  search: '',
  loading: false,
  mode: getApiMode(),
  actualSource: null,
  epgByChannelDate: new Map(),

  async load() {
    if (get().loading || get().channels.length) return
    set({ loading: true })
    const [channels, categories] = await Promise.all([api.getChannels(), api.getCategories()])
    set({
      channels,
      categories,
      loading: false,
      actualSource: channels[0]?.source ?? 'mock',
    })
  },

  async reload() {
    set({ loading: true, channels: [], categories: [], epgByChannelDate: new Map() })
    const [channels, categories] = await Promise.all([api.getChannels(), api.getCategories()])
    set({
      channels,
      categories,
      loading: false,
      actualSource: channels[0]?.source ?? 'mock',
    })
  },

  async toggleMode() {
    const next: ApiMode = get().mode === 'real' ? 'mock' : 'real'
    setApiMode(next)
    set({ mode: next })
    await get().reload()
  },

  setActiveCategory(cat) { set({ activeCategory: cat }) },
  setSearch(q) { set({ search: q }) },

  ensureEpg(channel, date) {
    const key = dayKey(channel.id, date)
    const existing = get().epgByChannelDate.get(key)
    if (existing) return existing
    if (inFlight.has(key)) return undefined
    inFlight.add(key)
    api.getEpgForDay(channel, date)
      .then((epg) => {
        const next = new Map(get().epgByChannelDate)
        next.set(key, epg)
        set({ epgByChannelDate: next })
      })
      .catch(() => { /* тихо игнорируем: канал может не иметь EPG */ })
      .finally(() => { inFlight.delete(key) })
    return undefined
  },
}))

export function filteredChannels(state: Pick<ChannelsState, 'channels' | 'activeCategory' | 'search'>, favorites: string[]): Channel[] {
  const q = state.search.trim().toLowerCase()
  const cat = state.activeCategory
  return state.channels.filter((c) => {
    if (cat === 'Избранное' && !favorites.includes(c.id)) return false
    if (cat === 'HD' && !c.hd) return false
    if (cat !== 'Все' && cat !== 'Избранное' && cat !== 'HD') {
      // реальные категории приходят в subjects; моки — в category
      const inSubjects = c.subjects?.includes(cat) ?? false
      if (!inSubjects && c.category !== cat) return false
    }
    if (q && !c.name.toLowerCase().includes(q)) return false
    return true
  })
}
