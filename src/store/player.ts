import { create } from 'zustand'

const LS_KEY = 'zala-web.lastChannel'

function loadChannel(): string | null {
  try {
    return localStorage.getItem(LS_KEY) || null
  } catch {
    return null // приватный режим
  }
}

function saveChannel(id: string | null): void {
  try {
    if (id) localStorage.setItem(LS_KEY, id)
    else localStorage.removeItem(LS_KEY)
  } catch { /* приватный режим */ }
}

interface PlayerState {
  currentChannelId: string | null
  /** timestamp «точки просмотра» для архива: null = live */
  timeshiftMs: number | null
  setChannel(id: string | null): void
  setTimeshift(ms: number | null): void
}

export const usePlayer = create<PlayerState>((set) => ({
  // канал переживает перезагрузку страницы
  currentChannelId: loadChannel(),
  timeshiftMs: null,
  setChannel: (id) => {
    saveChannel(id)
    set({ currentChannelId: id, timeshiftMs: null })
  },
  setTimeshift: (ms) => set({ timeshiftMs: ms }),
}))
