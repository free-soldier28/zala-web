// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChannelCard } from './ChannelCard'
import { usePlayer } from '../../store/player'
import { useFavorites } from '../../store/favorites'
import { useLang } from '../../i18n'
import type { Channel, Programme } from '../../api/types'

function makeChannel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'ch-1',
    number: 3,
    name: 'Первый',
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: 'https://example.com/stream.m3u8',
    ...overrides,
  }
}

function makeProgramme(overrides: Partial<Programme> = {}): Programme {
  const start = new Date(2026, 11, 23, 10, 0).getTime()
  return {
    id: 'p-1',
    channelId: 'ch-1',
    title: 'Новости',
    genre: 'Общие',
    start,
    stop: start + 3_600_000,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
  useLang.setState({ lang: 'ru' })
  usePlayer.setState({ currentChannelId: null, timeshiftStart: null })
  useFavorites.setState({ ids: [] })
})

afterEach(cleanup)

describe('ChannelCard', () => {
  it('рисует номер, название, логотип-заглушку и прочерк без программы', () => {
    const { container } = render(<ChannelCard channel={makeChannel()} />)

    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByText('Первый')).toBeTruthy()
    expect(screen.getByText('ПЕ')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.queryByText('HD')).toBeNull()
    const card = container.querySelector('[role="button"]') as HTMLElement
    expect(card.className).toContain('cursor-pointer')
  })

  it('показывает HD-бейдж и программу с временем', () => {
    render(<ChannelCard channel={makeChannel({ hd: true })} now={makeProgramme()} showLiveDot />)

    expect(screen.getByText('HD')).toBeTruthy()
    expect(screen.getByText('10:00 Новости')).toBeTruthy()
    expect(screen.getByLabelText('идёт сейчас')).toBeTruthy()
  })

  it('без showLiveDot точка «сейчас» не рисуется', () => {
    render(<ChannelCard channel={makeChannel()} now={makeProgramme()} />)

    expect(screen.queryByLabelText('идёт сейчас')).toBeNull()
    expect(screen.getByText('10:00 Новости')).toBeTruthy()
  })

  it('клик по карточке выбирает канал и запоминает его', () => {
    const { container } = render(<ChannelCard channel={makeChannel()} />)

    fireEvent.click(container.querySelector('[role="button"]')!)

    expect(usePlayer.getState().currentChannelId).toBe('ch-1')
    expect(usePlayer.getState().timeshiftStart).toBeNull()
    expect(localStorage.getItem('zala-web.lastChannel')).toBe('ch-1')
  })

  it('для взрослого канала выбор не сохраняется в localStorage', () => {
    const { container } = render(<ChannelCard channel={makeChannel({ id: 'adult-1', adult: true })} />)

    fireEvent.click(container.querySelector('[role="button"]')!)

    expect(usePlayer.getState().currentChannelId).toBe('adult-1')
    expect(localStorage.getItem('zala-web.lastChannel')).toBeNull()
  })

  it('выбирает канал с клавиатуры по Enter и пробелу', () => {
    const { container } = render(<ChannelCard channel={makeChannel()} />)
    const card = container.querySelector('[role="button"]') as HTMLElement

    fireEvent.keyDown(card, { key: 'Enter' })
    expect(usePlayer.getState().currentChannelId).toBe('ch-1')
    usePlayer.setState({ currentChannelId: null })

    fireEvent.keyDown(card, { key: ' ' })
    expect(usePlayer.getState().currentChannelId).toBe('ch-1')
  })

  it('игнорирует другие клавиши', () => {
    const { container } = render(<ChannelCard channel={makeChannel()} />)
    const card = container.querySelector('[role="button"]') as HTMLElement

    fireEvent.keyDown(card, { key: 'ArrowDown' })

    expect(usePlayer.getState().currentChannelId).toBeNull()
  })

  it('активный канал выделяется стилями', () => {
    usePlayer.setState({ currentChannelId: 'ch-1' })
    const { container } = render(<ChannelCard channel={makeChannel()} />)

    const card = container.querySelector('[role="button"]') as HTMLElement
    expect(card.className).toContain('bg-surface-2')
    expect(screen.getByText('Первый').className).toContain('font-semibold')
  })

  it('кнопка избранного переключает избранное и не выбирает канал', () => {
    const { container } = render(<ChannelCard channel={makeChannel()} />)
    const fav = screen.getByRole('button', { name: 'В избранное' })

    expect(fav.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(fav)

    expect(useFavorites.getState().ids).toEqual(['ch-1'])
    expect(usePlayer.getState().currentChannelId).toBeNull()
    expect(container.querySelector('[role="button"]')).toBeTruthy()

    const remove = screen.getByRole('button', { name: 'Убрать из избранного' })
    expect(remove.getAttribute('aria-pressed')).toBe('true')
    expect(remove.className).toContain('text-live')

    fireEvent.click(remove)
    expect(useFavorites.getState().ids).toEqual([])
  })
})
