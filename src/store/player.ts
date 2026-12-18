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
  /** с какого момента начать воспроизведение (мс) — «смотреть с начала»;
   *  null = прямой эфир */
  timeshiftStart: number | null
  setChannel(id: string | null, startAt?: number | null, persist?: boolean): void
  setTimeshift(startAt: number | null): void
}

export const usePlayer = create<PlayerState>((set) => ({
  // канал переживает перезагрузку страницы
  currentChannelId: loadChannel(),
  timeshiftStart: null,
  // persist=false — канал не запоминаем (например, каналы для взрослых)
  setChannel: (id, startAt = null, persist = true) => {
    if (persist) saveChannel(id)
    set({ currentChannelId: id, timeshiftStart: startAt })
  },
  setTimeshift: (startAt) => set({ timeshiftStart: startAt }),
}))
