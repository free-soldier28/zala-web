import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getEpgDayByChannel, getEpgRange } from './mock/epg'
import { mockChannels, mockCategories } from './mock/channels'
import { useLang } from '../i18n'

const real = vi.hoisted(() => ({
  fetchOttChannels: vi.fn(),
  fetchChannelSubjects: vi.fn(),
  fetchOttEpg: vi.fn(),
}))

vi.mock('./real/channels', () => ({
  fetchOttChannels: real.fetchOttChannels,
  fetchChannelSubjects: real.fetchChannelSubjects,
}))

vi.mock('./real/epg', () => ({
  fetchOttEpg: real.fetchOttEpg,
}))

import { api, getApiMode, setApiMode } from './index'

const realChannel = {
  id: 'c1',
  number: 1,
  name: 'Канал',
  category: 'Кино',
  genre: 'Кино',
  hd: false,
  colorSeed: '6d8fa3',
  streamUrl: 'https://example.com/live.m3u8',
  source: 'real' as const,
}

beforeEach(() => {
  localStorage.clear()
  useLang.getState().setLang('ru')
  real.fetchOttChannels.mockReset()
  real.fetchChannelSubjects.mockReset()
  real.fetchOttEpg.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('getApiMode / setApiMode', () => {
  it('по умолчанию — реальный режим', () => {
    expect(getApiMode()).toBe('real')
  })

  it('режим mock берётся из localStorage', () => {
    setApiMode('mock')
    expect(localStorage.getItem('zala-web.mode')).toBe('mock')
    expect(getApiMode()).toBe('mock')
  })

  it('неизвестное значение в localStorage игнорируется', () => {
    localStorage.setItem('zala-web.mode', 'something-else')
    expect(getApiMode()).toBe('real')
  })

  it('при недоступном localStorage считается реальный режим и setApiMode не падает', () => {
    const getItem = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('private mode')
    })
    expect(getApiMode()).toBe('real')
    getItem.mockRestore()

    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('private mode')
    })
    expect(() => setApiMode('mock')).not.toThrow()
    setItem.mockRestore()
  })
})

describe('api — мок-режим', () => {
  beforeEach(() => {
    setApiMode('mock')
  })

  it('getChannels возвращает демо-каналы', async () => {
    await expect(api.getChannels()).resolves.toBe(mockChannels)
    expect(real.fetchOttChannels).not.toHaveBeenCalled()
  })

  it('getCategories переводит служебные категории на язык интерфейса', async () => {
    await expect(api.getCategories()).resolves.toEqual(mockCategories)

    useLang.getState().setLang('en')
    await expect(api.getCategories()).resolves.toEqual([
      'All',
      'Favorites',
      'HD',
      'Общедоступный пакет',
      'Спорт',
      'Кино',
      'Познавательные',
      'Детские',
      'Музыка',
      'Развлекательные',
    ])
  })

  it('getEpgForDay и getEpgRange делегируют мок-генератору', async () => {
    const date = new Date(2026, 11, 18)
    const day = await api.getEpgForDay(mockChannels[0], date)
    expect(day).toEqual(getEpgDayByChannel(mockChannels[0], date))

    const range = await api.getEpgRange([mockChannels[0], mockChannels[1]], date, 2)
    expect(range).toEqual(getEpgRange([mockChannels[0], mockChannels[1]], date, 2))
  })
})

describe('api — реальный режим', () => {
  beforeEach(() => {
    setApiMode('real')
  })

  it('getChannels отдаёт каналы OTT, если они есть', async () => {
    real.fetchOttChannels.mockResolvedValue([realChannel])

    await expect(api.getChannels()).resolves.toEqual([realChannel])
    expect(real.fetchOttChannels).toHaveBeenCalledTimes(1)
  })

  it('getChannels падает на мок, если OTT вернул пустой список', async () => {
    real.fetchOttChannels.mockResolvedValue([])

    await expect(api.getChannels()).resolves.toBe(mockChannels)
  })

  it('getChannels падает на мок и пишет предупреждение при ошибке сети', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    real.fetchOttChannels.mockRejectedValue(new Error('network down'))

    await expect(api.getChannels()).resolves.toBe(mockChannels)
    expect(warn).toHaveBeenCalledWith('[ZALA] OTT API недоступен, показываем демо-каналы:', expect.any(Error))
  })

  it('getCategories собирает, фильтрует и сортирует категории по справочнику', async () => {
    real.fetchOttChannels.mockResolvedValue([
      { ...realChannel, id: '1', subjects: ['Кино', 'HD', 'Неизвестная'] },
      { ...realChannel, id: '2', subjects: ['Спорт'] },
      { ...realChannel, id: '3', subjects: ['Для взрослых', 'Общедоступный пакет'] },
      { ...realChannel, id: '4' },
    ])
    real.fetchChannelSubjects.mockResolvedValue([
      { id: '5009746', name: 'Кино', sortOrder: 1 },
      { id: '5009741', name: 'Спорт', sortOrder: 2 },
      { id: '5009747', name: 'Для взрослых', sortOrder: 3 },
      { id: '7236832', name: 'Общедоступный пакет', sortOrder: 0 },
    ])

    await expect(api.getCategories()).resolves.toEqual([
      'Все',
      'Избранное',
      'HD',
      'Общедоступный пакет',
      'Кино',
      'Спорт',
      'Для взрослых',
      'Неизвестная',
    ])
  })

  it('getCategories при ошибке сети падает на мок', async () => {
    real.fetchOttChannels.mockRejectedValue(new Error('fail'))
    real.fetchChannelSubjects.mockResolvedValue([])

    await expect(api.getCategories()).resolves.toEqual(mockCategories)
  })

  it('getEpgForDay для реального канала возвращает ответ OTT', async () => {
    const date = new Date(2026, 11, 18)
    const day = { channelId: 'c1', dateStart: date.getTime(), programmes: [] }
    real.fetchOttEpg.mockResolvedValue(day)

    await expect(api.getEpgForDay(realChannel, date)).resolves.toBe(day)
    expect(real.fetchOttEpg).toHaveBeenCalledWith(realChannel, date)
  })

  it('getEpgForDay возвращает пустые сутки, если EPG нет', async () => {
    const date = new Date(2026, 11, 18, 15, 30)
    real.fetchOttEpg.mockResolvedValue(null)

    const day = await api.getEpgForDay(realChannel, date)
    expect(day).toEqual({
      channelId: 'c1',
      dateStart: new Date(2026, 11, 18).getTime(),
      programmes: [],
    })
  })

  it('getEpgForDay не запрашивает OTT для мок-канала', async () => {
    const date = new Date(2026, 11, 18)
    const mockChannel = { ...realChannel, id: 'mock-1', source: undefined }

    const day = await api.getEpgForDay(mockChannel, date)
    expect(real.fetchOttEpg).not.toHaveBeenCalled()
    expect(day.channelId).toBe('mock-1')
    expect(day.programmes).toEqual([])
  })

  it('getEpgRange обходит дни и каналы по порядку', async () => {
    const start = new Date(2026, 11, 18, 12, 0)
    real.fetchOttEpg.mockImplementation(async (ch: { id: string }, d: Date) => ({
      channelId: ch.id,
      dateStart: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
      programmes: [],
    }))

    const range = await api.getEpgRange(
      [realChannel, { ...realChannel, id: 'c2' }],
      start,
      2,
    )

    expect(range.map((d) => [d.channelId, new Date(d.dateStart).getDate()])).toEqual([
      ['c1', 18],
      ['c2', 18],
      ['c1', 19],
      ['c2', 19],
    ])
  })
})
