/**
 * Протокол клиента управления: адреса API, полезная нагрузка состояния
 * и каталога каналов. Чистые функции — покрываются тестами.
 */
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import type { ControlConfig } from './config'

export const EVENTS_PATH = '/api/v1/zala/device/events'
export const STATE_PATH = '/api/v1/zala/device/state'
export const CATALOG_PATH = '/api/v1/zala/device/catalog'

export function apiUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`
}

/** URL SSE-потока; токен в query, потому что EventSource не умеет заголовки. */
export function eventsUrl(config: ControlConfig): string {
  const u = new URL(apiUrl(config.url, EVENTS_PATH))
  u.searchParams.set('token', config.token)
  return u.toString()
}

/** Паузы переподключения к SSE после HTTP-ошибки: нарастающие, дальше — последняя. */
export const RECONNECT_DELAYS_MS = [2000, 5000, 10_000, 30_000, 60_000] as const

/** Задержка перед переподключением (0-based номер неудачи подряд). */
export function nextReconnectDelay(failure: number): number {
  const last = RECONNECT_DELAYS_MS.length - 1
  return RECONNECT_DELAYS_MS[Math.min(Math.max(0, failure), last)]
}

export function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

export interface DeviceCatalogChannel {
  id: string
  number: number
  name: string
  category: string
  genre: string
  subjects: string[]
  hd: boolean
}

/** Каталог для сервера: без взрослых каналов, но с жанром/категорией для поиска. */
export function catalogPayload(channels: Channel[]): { channels: DeviceCatalogChannel[] } {
  return {
    channels: channels
      .filter((c) => !c.adult)
      .map((c) => ({
        id: c.id,
        number: c.number,
        name: c.name,
        category: c.category,
        genre: c.genre,
        subjects: c.subjects ?? [],
        hd: c.hd,
      })),
  }
}

export interface DeviceProgramme {
  title: string
  start: number
  stop: number
  description?: string
}

export interface DeviceStatePayload {
  current: { id: string; number: number; name: string } | null
  playing: boolean
  muted: boolean
  volume: number
  status: 'loading' | 'ready' | 'error'
  /** диагностика сбоев потока для логов аддона */
  streamError: string | null
  streamErrorAt: number | null
  streamRecoveredAt: number | null
  streamRetries: number
  lagSec: number
  archiveOn: boolean
  programmeTitle: string | null
  programme: DeviceProgramme | null
  language: string
  favorite: boolean
}

export interface DeviceStateExtra {
  language?: string
  favorite?: boolean
}

/** Состояние плеера для сервера (для голосового статуса и ответов Алисы). */
export function statePayload(
  channel: Channel | undefined,
  api: PlayerApi | null | undefined,
  extra: DeviceStateExtra = {},
): DeviceStatePayload {
  return {
    current: channel ? { id: channel.id, number: channel.number, name: channel.name } : null,
    playing: api?.playing ?? false,
    muted: api?.muted ?? false,
    volume: api?.volume ?? 0.8,
    status: api?.status ?? 'loading',
    streamError: api?.streamError ?? null,
    streamErrorAt: api?.streamErrorAt ?? null,
    streamRecoveredAt: api?.streamRecoveredAt ?? null,
    streamRetries: api?.streamRetries ?? 0,
    lagSec: Math.max(0, Math.round(api?.lagSec ?? 0)),
    archiveOn: api?.archiveOn ?? false,
    programmeTitle: api?.prog?.title ?? null,
    programme: api?.prog
      ? {
        title: api.prog.title,
        start: api.prog.start,
        stop: api.prog.stop,
        ...(api.prog.description ? { description: api.prog.description } : {}),
      }
      : null,
    language: extra.language ?? 'ru',
    favorite: Boolean(extra.favorite),
  }
}
