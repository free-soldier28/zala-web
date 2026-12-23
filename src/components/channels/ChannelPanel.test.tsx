// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChannelPanel } from './ChannelPanel'
import { useChannels, filteredChannels } from '../../store/channels'
import { usePlayer } from '../../store/player'
import { useFavorites } from '../../store/favorites'
import { useLang } from '../../i18n'
import type { Channel, EpgDay } from '../../api/types'

function makeChannel(id: string, overrides: Partial<Channel> = {}): Channel {
  return {
    id,
    number: Number(id.replace(/\D/g, '')) || 1,
    name: id,
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: `https://example.com/${id}.m3u8`,
    ...overrides,
  }
}

const channels: Channel[] = [
  makeChannel('ch-1', {
    name: 'Первый',
    number: 1,
    category: 'Общедоступный пакет',
    genre: 'Общие',
  }),
  makeChannel('ch-2', {
    name: 'Кино Канал',
    number: 2,
    hd: true,
    category: 'Кино',
    subjects: ['Кино'],
    genre: 'Кино',
  }),
  makeChannel('real-1', {
    name: 'Реальный',
    number: 3,
    source: 'real',
    category: 'Кино',
    subjects: ['Кино'],
    genre: 'Кино',
  }),
]

const nowTs = Date.now()
const nowProgramme = {
  id: 'p-now',
  channelId: 'ch-1',
  title: 'Вечерний эфир',
  genre: 'Общие',
  start: nowTs - 600_000,
  stop: nowTs + 3_600_000,
}

let load: Mock<() => Promise<void>>
let ensureEpg: Mock<(ch: Channel, date: Date) => EpgDay | undefined>
let loadSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  localStorage.clear()
  useLang.setState({ lang: 'ru' })
  usePlayer.setState({ currentChannelId: null, timeshiftStart: null })
  useFavorites.setState({ ids: [] })

  load = vi.fn(async () => {})
  ensureEpg = vi.fn((ch: Channel, date: Date): EpgDay | undefined => {
    if (ch.id !== 'ch-1') return undefined
    return {
      channelId: ch.id,
      dateStart: new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(),
      programmes: [nowProgramme],
    }
  })

  useChannels.setState({
    channels,
    categories: ['Все', 'Избранное', 'HD', 'Кино', 'Спорт'],
    activeCategory: 'Все',
    search: '',
    loading: false,
    epgByChannelDate: new Map(),
    epgSettled: new Set(),
    load,
    ensureEpg,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ChannelPanel', () => {
  it('загружает каналы и показывает список', () => {
    render(<ChannelPanel />)

    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Первый')).toBeTruthy()
    expect(screen.getByText('Кино Канал')).toBeTruthy()
    expect(screen.getByText('Реальный')).toBeTruthy()
  })

  it('показывает программу для демо-канала и не ходит за EPG для реального', () => {
    render(<ChannelPanel />)

    expect(ensureEpg).toHaveBeenCalledTimes(2)
    const ids = ensureEpg.mock.calls.map((c) => (c[0] as Channel).id)
    expect(ids).toEqual(['ch-1', 'ch-2'])
    expect(screen.getByText(new RegExp(nowProgramme.title))).toBeTruthy()
  })

  it('фильтрует каналы по поиску и показывает пустое состояние', () => {
    render(<ChannelPanel />)
    const input = screen.getByPlaceholderText('Поиск каналов…') as HTMLInputElement

    fireEvent.change(input, { target: { value: 'кино' } })
    expect(screen.getByText('Кино Канал')).toBeTruthy()
    expect(screen.queryByText('Первый')).toBeNull()
    expect(useChannels.getState().search).toBe('кино')

    fireEvent.change(input, { target: { value: 'нет такого' } })
    expect(screen.getByText('Ничего не найдено')).toBeTruthy()
  })

  it('переключает категории и разворачивает полный список категорий', () => {
    render(<ChannelPanel />)

    expect(screen.getByRole('button', { name: 'Все' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Избранное' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'HD' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Спорт' })).toBeNull()

    const more = screen.getByRole('button', { name: 'Ещё' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(more.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Спорт' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Свернуть' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'HD' }))
    expect(useChannels.getState().activeCategory).toBe('HD')
    expect(screen.getByText('Кино Канал')).toBeTruthy()
    expect(screen.queryByText('Первый')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }))
    expect(screen.queryByRole('button', { name: 'Спорт' })).toBeNull()
  })

  it('сохраняет активную категорию видимой в свёрнутом списке', () => {
    useChannels.setState({ activeCategory: 'Кино' })
    render(<ChannelPanel />)

    expect(screen.getByRole('button', { name: 'Кино' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Спорт' })).toBeNull()
  })

  it('фильтрует избранное через кнопку категории', () => {
    useFavorites.setState({ ids: ['ch-2'] })
    render(<ChannelPanel />)

    fireEvent.click(screen.getByRole('button', { name: 'Избранное' }))

    expect(screen.getByText('Кино Канал')).toBeTruthy()
    expect(screen.queryByText('Первый')).toBeNull()
  })

  it('прокручивает список к текущему каналу', () => {
    const scrollIntoView = vi.fn()
    loadSpy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(scrollIntoView)
    usePlayer.setState({ currentChannelId: 'ch-2' })

    render(<ChannelPanel />)

    expect(scrollIntoView).toHaveBeenCalled()
    expect(loadSpy).toHaveBeenCalled()
  })

  it('обновляет список при смене текущего канала', () => {
    const scrollIntoView = vi.fn()
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(scrollIntoView)
    render(<ChannelPanel />)
    scrollIntoView.mockClear()

    act(() => usePlayer.setState({ currentChannelId: 'ch-1' }))

    expect(scrollIntoView).toHaveBeenCalled()
  })
})

describe('filteredChannels', () => {
  it('возвращает все каналы без фильтров', () => {
    const result = filteredChannels({ channels, activeCategory: 'Все', search: '' }, [])
    expect(result.map((c) => c.id)).toEqual(['ch-1', 'ch-2', 'real-1'])
  })

  it('фильтрует по избранному, HD, категории и поиску', () => {
    expect(filteredChannels({ channels, activeCategory: 'Избранное', search: '' }, ['ch-1']).map((c) => c.id)).toEqual(['ch-1'])
    expect(filteredChannels({ channels, activeCategory: 'HD', search: '' }, []).map((c) => c.id)).toEqual(['ch-2'])
    expect(filteredChannels({ channels, activeCategory: 'Кино', search: '' }, []).map((c) => c.id)).toEqual(['ch-2', 'real-1'])
    expect(filteredChannels({ channels, activeCategory: 'Все', search: '  перв ' }, []).map((c) => c.id)).toEqual(['ch-1'])
  })

  it('сопоставляет реальные категории из subjects и обычные из category', () => {
    const custom = makeChannel('c-3', { name: 'Спорт ТВ', category: 'Спорт' })
    const subjectsOnly = makeChannel('c-4', { name: 'Через subjects', category: 'Прочее', subjects: ['Спорт'] })

    expect(filteredChannels({ channels: [custom, subjectsOnly], activeCategory: 'Спорт', search: '' }, []).map((c) => c.id))
      .toEqual(['c-3', 'c-4'])
  })
})
