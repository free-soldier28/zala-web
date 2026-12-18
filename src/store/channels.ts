import { create } from 'zustand'
import { api, getApiMode, setApiMode, type ApiMode, type Channel, type EpgDay } from '../api'
import { CACHE_NS, cacheAge, cacheDrop, cacheMigrate, cacheRead, cacheWrite, setCacheEvictor } from '../api/cache'
import { LANGS, t, useLang } from '../i18n'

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
/** Счётчик смен языка: ответы, начатые на прошлом языке, отбрасываем. */
let langGen = 0

// v2: в данных появился флаг adult — записи без него не используем.
// Кэш храним на каждом языке отдельно: категории и программа зависят от lang
const CH_CACHE = 'channels.v2'
const EPG_CACHE = 'epg.v2'
const cacheKey = (base: string) => `${base}:${useLang.getState().lang}`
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

/**
 * Ключ кэша текущего языка. Русский — ещё и переносит запись со старого
 * ключа (до появления языков кэш лежал без суффикса и был только русским),
 * чтобы после обновления не качать всё заново.
 */
function langCacheKey(base: string): string {
  const key = cacheKey(base)
  if (useLang.getState().lang === 'ru') cacheMigrate(base, key)
  return key
}

function readLangCache<T>(base: string, maxAgeMs: number): T | undefined {
  return cacheRead<T>(langCacheKey(base), maxAgeMs)
}

function hydrateChannels(): CachedChannels | undefined {
  const cached = readLangCache<CachedChannels>(CH_CACHE, 7 * 24 * 60 * 60 * 1000)
  if (!cached || !Array.isArray(cached.channels) || !cached.channels.length) return undefined
  // демо-каналы в кэш не пишем, но старые версии могли это сделать — игнорируем
  if (cached.channels[0]?.source !== 'real') return undefined
  return { channels: cached.channels, categories: Array.isArray(cached.categories) ? cached.categories : [] }
}

function hydrateEpg(): Map<string, EpgDay> {
  const raw = readLangCache<CachedEpg>(EPG_CACHE, Infinity)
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
    cacheWrite(cacheKey(EPG_CACHE), Object.fromEntries(entries))
  }, 700)
}

// кэш хранится на каждом языке отдельно, и вместе записи могут занять всю квоту
// хранилища — тогда перестанет сохраняться избранное и последний канал.
// Когда место кончается, жертвуем кэшами других языков, начиная с самого большого.
setCacheEvictor(() => {
  try {
    const s = window.localStorage
    const current = `:${useLang.getState().lang}`
    const victims: Array<{ key: string; size: number }> = []
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i)
      if (!key?.startsWith(CACHE_NS) || key.endsWith(current)) continue
      if (!LANGS.some((l) => key.endsWith(`:${l.code}`))) continue
      victims.push({ key, size: s.getItem(key)?.length ?? 0 })
    }
    victims.sort((a, b) => b.size - a.size)
    const victim = victims[0]
    if (!victim) return false
    s.removeItem(victim.key)
    return true
  } catch {
    return false
  }
})

export const useChannels = create<ChannelsState>((set, get) => {
  // гидратация из localStorage: первый рендер уже с каналами и программой
  const cachedChannels = hydrateChannels()
  const cachedEpg = hydrateEpg()
  // кэши ранних версий уже никем не читаются — освобождаем место
  cacheDrop('channels.v1')
  cacheDrop('epg.v1')

  return {
    channels: cachedChannels?.channels ?? [],
    categories: cachedChannels?.categories ?? [],
    activeCategory: t('all'),
    search: '',
    loading: false,
    mode: getApiMode(),
    actualSource: cachedChannels?.channels[0]?.source ?? null,
    epgByChannelDate: cachedEpg,
    epgSettled: new Set(cachedEpg.keys()),

    async load() {
      if (get().loading) return
      // данные из кэша ещё свежие — сеть не трогаем
      if (get().channels.length && cacheAge(cacheKey(CH_CACHE)) < CHANNELS_FRESH_MS) return
      await get().refresh()
    },

    /** Тихое обновление: старые каналы остаются на экране, пока грузятся новые. */
    async refresh() {
      if (get().loading) return
      set({ loading: true })
      const gen = langGen
      try {
        const [channels, categories] = await Promise.all([api.getChannels(), api.getCategories()])
        // язык сменился, пока грузили: ответ устарел, новым запросом занимается onLanguageChanged
        if (gen !== langGen) return
        if (!channels.length) return

        const incomingReal = channels[0]?.source === 'real'
        const currentReal = get().channels[0]?.source === 'real'
        // сеть подвела и пришёл демо-фолбэк: реальные каналы из кэша не затираем
        if (!incomingReal && currentReal) return

        const active = get().activeCategory
        set({
          channels,
          categories,
          // выбранной категории больше нет в списке (сменён язык, состав категорий
          // изменился) — иначе фильтр повиснет без своей кнопки
          activeCategory: categories.includes(active) ? active : t('all'),
          actualSource: channels[0]?.source ?? 'mock',
        })
        // кэшируем только настоящие каналы: иначе разовый сбой сети
        // залипает в localStorage и приложение открывается в демо-режиме
        if (incomingReal) cacheWrite(cacheKey(CH_CACHE), { channels, categories } satisfies CachedChannels)
      } finally {
        if (gen === langGen) set({ loading: false })
      }
    },

    async reload() {
      cacheDrop(cacheKey(CH_CACHE))
      cacheDrop(cacheKey(EPG_CACHE))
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

      const gen = langGen
      inFlight.add(key)
      api.getEpgForDay(channel, date)
        .then((epg) => {
          if (gen !== langGen) return
          const next = new Map(get().epgByChannelDate)
          next.set(key, epg)
          const settled = new Set(get().epgSettled)
          settled.add(key)
          epgStamps.set(key, Date.now())
          set({ epgByChannelDate: next, epgSettled: settled })
          scheduleEpgPersist()
        })
        .catch(() => {
          if (gen !== langGen) return
          // сеть подвела — дадим паре повторных попыток, но не крутим спиннер вечно
          const n = (attempts.get(key) ?? 0) + 1
          attempts.set(key, n)
          if (n >= 3) set({ epgSettled: new Set(get().epgSettled).add(key) })
        })
        // запрос прошлого языка не должен снимать метку «в полёте» с нового запроса того же дня
        .finally(() => { if (gen === langGen) inFlight.delete(key) })

      return undefined
    },
  }
})

/**
 * Смена языка: категории и программа приходят на другом языке — программу
 * сбрасываем и грузим заново, каналы остаются на экране, пока едут новые
 * (поток при этом не прерывается). Отметки «попытки исчерпаны» тоже
 * сбрасываем: на новом языке это другие запросы.
 */
function onLanguageChanged(): void {
  langGen++
  epgStamps.clear()
  inFlight.clear()
  attempts.clear()
  // каналы при старте читаются только один раз — старый русский кэш
  // переносим и здесь, иначе он останется мусором
  langCacheKey(CH_CACHE)
  const epg = hydrateEpg()
  useChannels.setState({
    activeCategory: t('all'),
    epgByChannelDate: epg,
    epgSettled: new Set(epg.keys()),
    loading: false,
  })
  void useChannels.getState().refresh()
}

useLang.subscribe((state, prev) => {
  if (state.lang !== prev.lang) onLanguageChanged()
})

export function filteredChannels(state: Pick<ChannelsState, 'channels' | 'activeCategory' | 'search'>, favorites: string[]): Channel[] {
  const q = state.search.trim().toLowerCase()
  const cat = state.activeCategory
  const all = t('all')
  const fav = t('favorites')
  return state.channels.filter((c) => {
    if (cat === fav && !favorites.includes(c.id)) return false
    if (cat === 'HD' && !c.hd) return false
    if (cat !== all && cat !== fav && cat !== 'HD') {
      // реальные категории приходят в subjects; моки — в category
      const inSubjects = c.subjects?.includes(cat) ?? false
      if (!inSubjects && c.category !== cat) return false
    }
    if (q && !c.name.toLowerCase().includes(q)) return false
    return true
  })
}
