import { create } from 'zustand'
import { api, type Channel, type EpgDay } from '../api'

interface ChannelsState {
  channels: Channel[]
  categories: string[]
  activeCategory: string
  search: string
  loading: boolean
  epgByChannelDate: Map<string, EpgDay>
  load(): Promise<void>
  setActiveCategory(cat: string): void
  setSearch(q: string): void
  /** Возвращает EPG канала на дату; подгружает, если ещё нет. */
  ensureEpg(channel: Channel, date: Date): EpgDay | undefined
}

const dayKey = (channelId: string, d: Date) =>
  `${channelId}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export const useChannels = create<ChannelsState>((set, get) => ({
  channels: [],
  categories: [],
  activeCategory: 'Все',
  search: '',
  loading: false,
  epgByChannelDate: new Map(),

  async load() {
    if (get().loading || get().channels.length) return
    set({ loading: true })
    const [channels, categories] = await Promise.all([api.getChannels(), api.getCategories()])
    set({ channels, categories, loading: false })
  },

  setActiveCategory(cat) { set({ activeCategory: cat }) },
  setSearch(q) { set({ search: q }) },

  ensureEpg(channel, date) {
    const key = dayKey(channel.id, date)
    const map = get().epgByChannelDate
    const existing = map.get(key)
    if (existing) return existing
    api.getEpgForDay(channel, date).then((epg) => {
      const next = new Map(get().epgByChannelDate)
      next.set(key, epg)
      set({ epgByChannelDate: next })
    })
    return undefined
  },
}))

export function filteredChannels(state: Pick<ChannelsState, 'channels' | 'activeCategory' | 'search'>, favorites: string[]): Channel[] {
  const q = state.search.trim().toLowerCase()
  return state.channels.filter((c) => {
    if (state.activeCategory === 'Избранное' && !favorites.includes(c.id)) return false
    if (state.activeCategory === 'HD' && !c.hd) return false
    if (
      state.activeCategory !== 'Все' && state.activeCategory !== 'Избранное' && state.activeCategory !== 'HD' &&
      c.category !== state.activeCategory
    ) return false
    if (q && !c.name.toLowerCase().includes(q)) return false
    return true
  })
}
