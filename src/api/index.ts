import type { Channel, EpgDay } from './types'
import { mockChannels, mockCategories } from './mock/channels'
import { getEpgDayByChannel, getEpgRange } from './mock/epg'

export interface IZalaApi {
  getChannels(): Promise<Channel[]>
  getCategories(): Promise<string[]>
  /** Программа передач канала на конкретную дату (локальные сутки). */
  getEpgForDay(channel: Channel, date: Date): Promise<EpgDay>
  /** Программа на несколько дней для нескольких каналов (для EPG-сетки). */
  getEpgRange(channels: Channel[], startDate: Date, days: number): Promise<EpgDay[]>
}

/** Мок-адаптер: демо-каналы, детерминированный EPG, публичные HLS-потоки. */
const mockApi: IZalaApi = {
  async getChannels() {
    return mockChannels
  },
  async getCategories() {
    return mockCategories
  },
  async getEpgForDay(channel, date) {
    return getEpgDayByChannel(channel, date)
  },
  async getEpgRange(channels, startDate, days) {
    return getEpgRange(channels, startDate, days)
  },
}

/**
 * Выбор адаптера: VITE_API_MODE=real подключит backend-прокси к порталу ZALA
 * (этап 2). Пока всегда mock.
 */
export const api: IZalaApi = mockApi

export type { Channel, Programme, EpgDay } from './types'
