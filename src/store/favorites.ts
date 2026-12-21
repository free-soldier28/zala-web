import { create } from 'zustand'

const LS_KEY = 'zala-web.favorites'

function load(): string[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

function persist(ids: string[]): void {
  try { localStorage.setItem(LS_KEY, JSON.stringify(ids)) } catch { /* приватный режим */ }
}

interface FavoritesState {
  ids: string[]
  toggle(id: string): void
  add(id: string): void
  remove(id: string): void
  has(id: string): boolean
}

export const useFavorites = create<FavoritesState>((set, get) => ({
  ids: load(),
  toggle(id) {
    const cur = get().ids
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    set({ ids: next })
    persist(next)
  },
  add(id) {
    const cur = get().ids
    if (cur.includes(id)) return
    const next = [...cur, id]
    set({ ids: next })
    persist(next)
  },
  remove(id) {
    const cur = get().ids
    if (!cur.includes(id)) return
    const next = cur.filter((x) => x !== id)
    set({ ids: next })
    persist(next)
  },
  has(id) { return get().ids.includes(id) },
}))
