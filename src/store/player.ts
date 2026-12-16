import { create } from 'zustand'

interface PlayerState {
  currentChannelId: string | null
  /** timestamp «точки просмотра» для архива: null = live */
  timeshiftMs: number | null
  setChannel(id: string | null): void
  setTimeshift(ms: number | null): void
}

export const usePlayer = create<PlayerState>((set) => ({
  currentChannelId: null,
  timeshiftMs: null,
  setChannel: (id) => set({ currentChannelId: id, timeshiftMs: null }),
  setTimeshift: (ms) => set({ timeshiftMs: ms }),
}))
