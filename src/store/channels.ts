import { create } from 'zustand'
import { api, getApiMode, setApiMode, type ApiMode, type Channel, type EpgDay } from '../api'
import { cacheAge, cacheDrop, cacheRead, cacheWrite } from '../api/cache'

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
  /** каналы/даты, по которым запрос программы уже завершён */
  epgSettled: Set<string>
  load(): Promise<void>
  refresh(): Promise<void>
  reload(): Promise<void>
  toggleMode(): Promise<void>
  setActiveCategory(cat: string): void
  setSearch(q: string): void
  /** Возвращает EPG канала на дату; подгружает, если ещё нет. */
  ensureEpg(channel: Channel, date: Date): EpgDay | undefined
}

const dayKey = (channelId: string, d: Date) =>
  `${channelId}|${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Ключ кэша программы — тот же, что в epgByChannelDate. */
export function epgKeyFor(channelId: string, date: Date): string {
  return dayKey(channelId, date)
}

/** Защита от дублей: пока запрос в полёте, повторно не запускаем. */
const inFlight = new Set<string>()
/** Счётчик неудачных попыток: после трёх перестаём показывать «загрузку». */
const attempts = new Map<string, number>()

// v2: в данных появился флаг adult — записи без него не используем
const CH_CACHE = 'channels.v2'
const EPG_CACHE = 'epg.v2'
/** Список каналов считаем свежим 10 минут — реже не нужно. */
const CHANNELS_FRESH_MS = 10 * 60 * 1000
/** Программа дня обновляется редко; вчерашние/прошедшие дни храним всегда. */
const EPG_FRESH_MS = 30 * 60 * 1000
const EPG_CACHE_LIMIT = 120

interface CachedChannels {
  channels: Channel[]
  categories: string[]
}

type CachedEpg = Record<string, { at: number; day: EpgDay }>

/** Когда запись положена в кэш — чтобы при выгрузке отбросить самые старые. */
const epgStamps = new Map<string, number>()

function hydrateChannels(): CachedChannels | undefined {
  const cached = cacheRead<CachedChannels>(CH_CACHE, 7 * 24 * 60 * 60 * 1000)
  if (!cached || !Array.isArray(cached.channels) || !cached.channels.length) return undefined
  // демо-каналы в кэш не пишем, но старые версии могли это сделать — игнорируем
  if (cached.channels[0]?.source !== 'real') return undefined
  return { channels: cached.channels, categories: Array.isArray(cached.categories) ? cached.categories : [] }
}

function hydrateEpg(): Map<string, EpgDay> {
  const raw = cacheRead<CachedEpg>(EPG_CACHE, Infinity)
  const map = new Map<string, EpgDay>()
  if (!raw) return map
  const now = Date.now()
  for (const [key, entry] of Object.entries(raw)) {
    if (!entry?.day || !Array.isArray(entry.day.programmes)) continue
    const last = entry.day.programmes[entry.day.programmes.length - 1]
    const isPastDay = !last || last.stop < now
    if (!isPastDay && now - entry.at > EPG_FRESH_MS) continue
    // пустой день — это неудачная попытка, а не «программы нет»: пропускаем
    if (!entry.day.programmes.length) continue
    map.set(key, entry.day)
    epgStamps.set(key, entry.at)
  }
  return map
}

let persistTimer: ReturnType<typeof setTimeout> | null = null

/** Сохраняем программу редко (debounce) и с ограничением по размеру. */
function scheduleEpgPersist(): void {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    const state = useChannels.getState()
    // программу демо-каналов не храним: у них другие id и она мусорит в кэше
    if (state.channels[0]?.source !== 'real') return
    const entries = [...state.epgByChannelDate.entries()]
      .filter(([, day]) => day.programmes.length > 0)
      .map(([key, day]) => [key, { at: epgStamps.get(key) ?? Date.now(), day }] as const)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, EPG_CACHE_LIMIT)
    cacheWrite(EPG_CACHE, Object.fromEntries(entries))
  }, 700)
}

export const useChannels = create<ChannelsState>((set, get) => {
  // гидратация из localStorage: первый рендер уже с каналами и программой
  const cachedChannels = hydrateChannels()
  const cachedEpg = hydrateEpg()

  return {
    channels: cachedChannels?.channels ?? [],
    categories: cachedChannels?.categories ?? [],
    activeCategory: 'Все',
    search: '',
    loading: false,
    mode: getApiMode(),
    actualSource: cachedChannels?.channels[0]?.source ?? null,
    epgByChannelDate: cachedEpg,
    epgSettled: new Set(cachedEpg.keys()),

    async load() {
      if (get().loading) return
      // данные из кэша ещё свежие — сеть не трогаем
      if (get().channels.length && cacheAge(CH_CACHE) < CHANNELS_FRESH_MS) return
      await get().refresh()
    },

    /** Тихое обновление: старые каналы остаются на экране, пока грузятся новые. */
    async refresh() {
      if (get().loading) return
      set({ loading: true })
      try {
        const [channels, categories] = await Promise.all([api.getChannels(), api.getCategories()])
        if (!channels.length) return

        const incomingReal = channels[0]?.source === 'real'
        const currentReal = get().channels[0]?.source === 'real'
        // сеть подвела и пришёл демо-фолбэк: реальные каналы из кэша не затираем
        if (!incomingReal && currentReal) return

        set({
          channels,
          categories,
          actualSource: channels[0]?.source ?? 'mock',
        })
        // кэшируем только настоящие каналы: иначе разовый сбой сети
        // залипает в localStorage и приложение открывается в демо-режиме
        if (incomingReal) cacheWrite(CH_CACHE, { channels, categories } satisfies CachedChannels)
      } finally {
        set({ loading: false })
      }
    },

    async reload() {
      cacheDrop(CH_CACHE)
      cacheDrop(EPG_CACHE)
      epgStamps.clear()
      inFlight.clear()
      attempts.clear()
      set({
        channels: [],
        categories: [],
        epgByChannelDate: new Map(),
        epgSettled: new Set(),
        actualSource: null,
      })
      await get().refresh()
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
      if (get().epgSettled.has(key) || inFlight.has(key)) return undefined

      inFlight.add(key)
      api.getEpgForDay(channel, date)
        .then((epg) => {
          const next = new Map(get().epgByChannelDate)
          next.set(key, epg)
          const settled = new Set(get().epgSettled)
          settled.add(key)
          epgStamps.set(key, Date.now())
          set({ epgByChannelDate: next, epgSettled: settled })
          scheduleEpgPersist()
        })
        .catch(() => {
          // сеть подвела — дадим паре повторных попыток, но не крутим спиннер вечно
          const n = (attempts.get(key) ?? 0) + 1
          attempts.set(key, n)
          if (n >= 3) set({ epgSettled: new Set(get().epgSettled).add(key) })
        })
        .finally(() => { inFlight.delete(key) })

      return undefined
    },
  }
})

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
