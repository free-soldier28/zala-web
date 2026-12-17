import type { Channel, EpgDay } from './types'
import { mockChannels, mockCategories } from './mock/channels'
import { getEpgDayByChannel, getEpgRange } from './mock/epg'
import { fetchOttChannels } from './real/channels'
import { fetchOttEpg } from './real/epg'

export interface IZalaApi {
  getChannels(): Promise<Channel[]>
  getCategories(): Promise<string[]>
  /** Программа передач канала на конкретную дату (локальные сутки). */
  getEpgForDay(channel: Channel, date: Date): Promise<EpgDay>
  /** Программа на несколько дней для нескольких каналов (для EPG-сетки). */
  getEpgRange(channels: Channel[], startDate: Date, days: number): Promise<EpgDay[]>
}

export type ApiMode = 'mock' | 'real'

const MODE_KEY = 'zala-web.mode'

export function getApiMode(): ApiMode {
  const env = (import.meta as { env?: Record<string, string> }).env?.VITE_API_MODE
  if (env === 'real' || env === 'mock') return env
  try {
    // по умолчанию — реальные каналы; 'mock' остаётся для отладки через localStorage
    return localStorage.getItem(MODE_KEY) === 'mock' ? 'mock' : 'real'
  } catch {
    return 'real'
  }
}

export function setApiMode(mode: ApiMode): void {
  try { localStorage.setItem(MODE_KEY, mode) } catch { /* приватный режим */ }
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

/** Реальный адаптер: публичный OTT API Зала (fe.svc.ott.zala.by). */
const realApi: IZalaApi = {
  async getChannels() {
    const channels = await fetchOttChannels()
    return channels
  },
  async getCategories() {
    const channels = await fetchOttChannels()
    const order = ['Общедоступный пакет', 'Кино', 'Спорт', 'Познавательные', 'Развлекательные', 'Музыкальные', 'Новости', 'Детские', 'Религиозные/Этнические', 'Эфирные', 'Для взрослых']
    const present = new Set<string>()
    for (const c of channels) for (const s of c.subjects ?? []) if (s !== 'HD') present.add(s)
    const sorted = [...present].sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b)
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })
    return ['Все', 'Избранное', 'HD', ...sorted]
  },
  async getEpgForDay(channel, date) {
    if (channel.source === 'real') {
      const day = await fetchOttEpg(channel, date)
      if (day) return day
    }
    // без EPG — пустые сутки (не подменяем демо-передачами реальные каналы)
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    return { channelId: channel.id, dateStart: d.getTime(), programmes: [] }
  },
  async getEpgRange(channels, startDate, days) {
    const out: EpgDay[] = []
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
      for (const ch of channels) {
        out.push(await realApi.getEpgForDay(ch, d))
      }
    }
    return out
  },
}

/** Адаптер с фолбэком на мок, если реальный API недоступен. */
export const api: IZalaApi = {
  async getChannels() {
    if (getApiMode() === 'real') {
      try {
        const channels = await realApi.getChannels()
        if (channels.length) return channels
      } catch (e) {
        console.warn('[ZALA] OTT API недоступен, показываем демо-каналы:', e)
      }
    }
    return mockApi.getChannels()
  },
  getCategories() {
    return getApiMode() === 'real' ? realApi.getCategories().catch(() => mockApi.getCategories()) : mockApi.getCategories()
  },
  getEpgForDay(channel, date) {
    return getApiMode() === 'real' ? realApi.getEpgForDay(channel, date) : mockApi.getEpgForDay(channel, date)
  },
  getEpgRange(channels, startDate, days) {
    return getApiMode() === 'real' ? realApi.getEpgRange(channels, startDate, days) : mockApi.getEpgRange(channels, startDate, days)
  },
}

export type { Channel, Programme, EpgDay } from './types'
