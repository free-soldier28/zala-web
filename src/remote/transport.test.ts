import { describe, expect, it } from 'vitest'
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import {
  apiUrl,
  authHeaders,
  catalogPayload,
  eventsUrl,
  nextReconnectDelay,
  RECONNECT_DELAYS_MS,
  statePayload,
} from './transport'

const channel: Channel = {
  id: 'ch1',
  number: 5,
  name: 'Россия 1',
  category: 'Общедоступный',
  subjects: ['Общедоступный', 'HD'],
  genre: 'Общедоступный',
  hd: true,
  colorSeed: 'aabbcc',
  streamUrl: 'https://example.com/live.m3u8',
  source: 'real',
}

describe('transport — протокол клиента управления', () => {
  it('строит URL API и SSE с токеном в query', () => {
    expect(apiUrl('https://control.example.com/', '/api/v1/x')).toBe('https://control.example.com/api/v1/x')
    expect(authHeaders('abc')).toEqual({
      Authorization: 'Bearer abc',
      'Content-Type': 'application/json',
    })
    const u = new URL(eventsUrl({ url: 'https://control.example.com', token: 'a b+c' }))
    expect(u.pathname).toBe('/api/v1/zala/device/events')
    expect(u.searchParams.get('token')).toBe('a b+c')
  })

  it('даёт нарастающие паузы переподключения с потолком', () => {
    expect(RECONNECT_DELAYS_MS[0]).toBeLessThan(RECONNECT_DELAYS_MS[1])
    expect(nextReconnectDelay(0)).toBe(RECONNECT_DELAYS_MS[0])
    expect(nextReconnectDelay(1)).toBe(RECONNECT_DELAYS_MS[1])
    const last = RECONNECT_DELAYS_MS[RECONNECT_DELAYS_MS.length - 1]
    expect(nextReconnectDelay(RECONNECT_DELAYS_MS.length - 1)).toBe(last)
    expect(nextReconnectDelay(RECONNECT_DELAYS_MS.length + 10)).toBe(last)
    // отрицательный номер неудачи не ломает паузу
    expect(nextReconnectDelay(-1)).toBe(RECONNECT_DELAYS_MS[0])
  })

  it('каталог исключает взрослые каналы и передаёт жанр/категорию', () => {
    const payload = catalogPayload([
      channel,
      { ...channel, id: 'adult', adult: true },
    ])
    expect(payload.channels).toEqual([{
      id: 'ch1',
      number: 5,
      name: 'Россия 1',
      category: 'Общедоступный',
      genre: 'Общедоступный',
      subjects: ['Общедоступный', 'HD'],
      hd: true,
    }])
  })

  it('состояние содержит канал, громкость, язык и избранное', () => {
    const api = {
      playing: true,
      muted: false,
      volume: 0.6,
      status: 'ready',
      lagSec: 12.6,
      archiveOn: true,
      prog: undefined,
    } as unknown as PlayerApi
    const payload = statePayload(channel, api, { language: 'en', favorite: true })
    expect(payload).toEqual({
      current: { id: 'ch1', number: 5, name: 'Россия 1' },
      playing: true,
      muted: false,
      volume: 0.6,
      status: 'ready',
      streamError: null,
      streamErrorAt: null,
      streamRecoveredAt: null,
      streamRetries: 0,
      lagSec: 13,
      archiveOn: true,
      programmeTitle: null,
      programme: null,
      language: 'en',
      favorite: true,
    })
  })

  it('передаёт текущую передачу из плеера', () => {
    const api = {
      prog: { id: 'pr', channelId: 'ch1', title: 'Новости', genre: '', start: 1000, stop: 2000, description: 'Описание' },
      status: 'ready',
    } as unknown as PlayerApi
    const payload = statePayload(channel, api)
    expect(payload.programme).toEqual({ title: 'Новости', start: 1000, stop: 2000, description: 'Описание' })
    expect(payload.programmeTitle).toBe('Новости')
  })

  it('без API отдаёт безопасные значения по умолчанию', () => {
    const payload = statePayload(undefined, null)
    expect(payload.current).toBeNull()
    expect(payload.playing).toBe(false)
    expect(payload.volume).toBe(0.8)
    expect(payload.language).toBe('ru')
  })
})
