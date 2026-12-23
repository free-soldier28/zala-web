// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { PlayerPage } from './PlayerPage'
import { usePlayer } from '../store/player'
import { useFavorites } from '../store/favorites'
import { useLang, fmtTime } from '../i18n'
import type { Channel, Programme } from '../api/types'

const hookState = vi.hoisted(() => ({ current: null as any }))
const videoProps = vi.hoisted(() => ({ current: null as any }))

vi.mock('../hooks/useCurrentChannel', () => ({
  useCurrentChannel: () => hookState.current,
}))

vi.mock('../components/player/VideoPlayer', () => ({
  VideoPlayer: (props: any) => {
    videoProps.current = props
    return <div data-testid="video" />
  },
}))

vi.mock('../components/channels/ChannelPanel', () => ({
  ChannelPanel: () => (
    <div>
      <div data-channel="ch-1">
        <span data-testid="pick-channel">выбрать</span>
        <button type="button" data-no-close data-testid="fav-channel">сердце</button>
      </div>
      <span data-testid="blank">пусто</span>
    </div>
  ),
}))

function makeChannel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'ch-1',
    number: 1,
    name: 'Первый',
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: 'https://example.com/stream.m3u8',
    source: 'real',
    ...overrides,
  }
}

function makeProgramme(id: string, title: string, overrides: Partial<Programme> = {}): Programme {
  const start = new Date(2026, 11, 23, 10, 0).getTime()
  return {
    id,
    channelId: 'ch-1',
    title,
    genre: 'Кино',
    start,
    stop: start + 3_600_000,
    ...overrides,
  }
}

const channel = makeChannel()
const nowProgramme = makeProgramme('p-now', 'Вечерний эфир', {
  description: 'Описание текущей передачи',
  imageUrl: 'https://example.com/now.jpg',
  ageRating: 12,
})
const nextProgramme = makeProgramme('p-next', 'Ночной сеанс', {
  start: nowProgramme.stop,
  stop: nowProgramme.stop + 3_600_000,
})

beforeEach(() => {
  localStorage.clear()
  useLang.setState({ lang: 'ru' })
  usePlayer.setState({ currentChannelId: 'ch-1', timeshiftStart: null })
  useFavorites.setState({ ids: [] })
  videoProps.current = null
  hookState.current = {
    channel,
    now: nowProgramme,
    next: nextProgramme,
    programmes: [nowProgramme, nextProgramme],
    restOfDay: [nowProgramme, nextProgramme],
    epgPending: false,
    archiveDepth: 3600,
    nowTs: Date.now(),
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('PlayerPage', () => {
  it('показывает загрузку, если текущий канал ещё не выбран', () => {
    hookState.current = { ...hookState.current, channel: undefined }
    render(<PlayerPage />)

    expect(screen.getByText('Загрузка каналов…')).toBeTruthy()
    expect(screen.queryByTestId('video')).toBeNull()
  })

  it('передаёт параметры в плеер и рисует «Сейчас» / «Далее»', () => {
    usePlayer.setState({ currentChannelId: 'ch-1', timeshiftStart: 123456 })
    const { container } = render(<PlayerPage />)

    expect(videoProps.current.src).toBe(channel.streamUrl)
    expect(videoProps.current.title).toBe(channel.name)
    expect(videoProps.current.subtitle).toBe(
      `${fmtTime(nowProgramme.start)}–${fmtTime(nowProgramme.stop)} · ${nowProgramme.title}`,
    )
    expect(videoProps.current.forceLive).toBe(true)
    expect(videoProps.current.archiveSeconds).toBe(3600)
    expect(videoProps.current.programmes).toEqual([nowProgramme, nextProgramme])
    expect(videoProps.current.startAt).toBe(123456)

    expect(screen.getAllByText('Вечерний эфир').length).toBeGreaterThan(0)
    expect(screen.getByText('Описание текущей передачи')).toBeTruthy()
    expect(screen.getAllByText('Ночной сеанс').length).toBeGreaterThan(0)
    expect(screen.getAllByText(`${fmtTime(nowProgramme.start)} – ${fmtTime(nowProgramme.stop)}`).length).toBeGreaterThan(0)

    const nowImage = container.querySelector('img[src="https://example.com/now.jpg"]') as HTMLImageElement
    fireEvent.error(nowImage)
    expect(nowImage.style.display).toBe('none')
  })

  it('без текущей передачи подзаголовок плеера не задан', () => {
    hookState.current = { ...hookState.current, now: undefined, next: undefined }
    render(<PlayerPage />)

    expect(videoProps.current.subtitle).toBeUndefined()
    // в «Сейчас» и «Далее» — прочерки
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })

  it('показывает состояния загрузки программы', () => {
    hookState.current = {
      ...hookState.current,
      now: undefined,
      next: undefined,
      restOfDay: [],
      epgPending: true,
    }
    const { container } = render(<PlayerPage />)

    expect(screen.getByText('Загрузка программы…')).toBeTruthy()
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
    expect(screen.queryByText('Программа недоступна')).toBeNull()
  })

  it('показывает сообщение, когда программа дня недоступна', () => {
    hookState.current = { ...hookState.current, restOfDay: [], epgPending: false }
    render(<PlayerPage />)

    expect(screen.getByText('Программа недоступна')).toBeTruthy()
  })

  it('в мобильной шапке показывает «Каналы», если программы нет', () => {
    hookState.current = { ...hookState.current, now: undefined, epgPending: false }
    render(<PlayerPage />)
    const mobileButton = screen.getAllByRole('button').find(
      (b) => !b.getAttribute('aria-label') && b.textContent?.includes(channel.name),
    )
    expect(mobileButton?.textContent).toContain('Каналы')
  })

  it('зовёт onLive при возврате в эфир', () => {
    usePlayer.setState({ timeshiftStart: 123456 })
    render(<PlayerPage />)

    act(() => videoProps.current.onLive())

    expect(usePlayer.getState().timeshiftStart).toBeNull()
  })

  it('открывает и закрывает шторку каналов по backdrop', () => {
    render(<PlayerPage />)
    const openButton = screen.getAllByRole('button').find(
      (b) => !b.getAttribute('aria-label') && b.textContent?.includes(channel.name),
    )!
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(openButton)
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть список каналов' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('закрывает шторку после выбора канала, но не после сердечка', () => {
    render(<PlayerPage />)
    const openButton = screen.getAllByRole('button').find(
      (b) => !b.getAttribute('aria-label') && b.textContent?.includes(channel.name),
    )!

    fireEvent.click(openButton)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByTestId('fav-channel'))
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.click(within(dialog).getByTestId('blank'))
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.click(within(dialog).getByTestId('pick-channel'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('переключает избранное текущего канала в мобильной шапке', () => {
    render(<PlayerPage />)
    const fav = screen.getByRole('button', { name: 'Добавить в избранное' })
    expect(fav.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(fav)
    expect(useFavorites.getState().ids).toEqual(['ch-1'])
    expect(screen.getByRole('button', { name: 'Убрать из избранного' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('показывает «С начала» для реального канала и запускает timeshift', () => {
    hookState.current = { ...hookState.current, nowTs: nowProgramme.start + 120_000, archiveDepth: 3600 }
    render(<PlayerPage />)

    const fromStart = screen.getByRole('button', { name: 'С начала' })
    fireEvent.click(fromStart)

    expect(usePlayer.getState().timeshiftStart).toBe(nowProgramme.start)
  })

  it('не показывает «С начала» для демо-канала, рано или вне глубины архива', () => {
    hookState.current = { ...hookState.current, channel: makeChannel({ source: 'mock' }), nowTs: nowProgramme.start + 120_000 }
    const demo = render(<PlayerPage />)
    expect(screen.queryByRole('button', { name: 'С начала' })).toBeNull()
    demo.unmount()

    hookState.current = { ...hookState.current, channel, nowTs: nowProgramme.start + 30_000 }
    const early = render(<PlayerPage />)
    expect(screen.queryByRole('button', { name: 'С начала' })).toBeNull()
    early.unmount()

    hookState.current = { ...hookState.current, nowTs: nowProgramme.start + 7_200_000, archiveDepth: 3600 }
    render(<PlayerPage />)
    expect(screen.queryByRole('button', { name: 'С начала' })).toBeNull()
  })

  it('показывает «С начала» для реального канала без измеренной глубины архива', () => {
    hookState.current = {
      ...hookState.current,
      nowTs: nowProgramme.start + 120_000,
      archiveDepth: undefined,
    }
    render(<PlayerPage />)

    expect(screen.getByRole('button', { name: 'С начала' })).toBeTruthy()
  })

  it('раскрывает описание и постер программы по клику', () => {
    const p = makeProgramme('p-1', 'Фильм', {
      description: 'Интересное описание',
      imageUrl: 'https://example.com/poster.jpg',
      ageRating: 16,
      genre: 'Кино',
    })
    hookState.current = { ...hookState.current, restOfDay: [p] }
    const { container } = render(<PlayerPage />)

    const title = screen.getByText('Фильм')
    const rowButton = title.closest('button')!
    expect(rowButton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('16+')).toBeTruthy()
    expect(screen.getByText('Кино')).toBeTruthy()
    expect(screen.queryByText('Интересное описание')).toBeNull()

    fireEvent.click(rowButton)
    expect(rowButton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Интересное описание')).toBeTruthy()
    const img = container.querySelector('img[src="https://example.com/poster.jpg"]') as HTMLImageElement
    expect(img).toBeTruthy()

    fireEvent.error(img)
    expect(img.style.display).toBe('none')

    fireEvent.click(rowButton)
    expect(rowButton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Интересное описание')).toBeNull()
  })

  it('не раскрывает строку без деталей и скрывает жанр-заглушку', () => {
    const p = makeProgramme('p-2', 'Короткая передача', { genre: 'Общие' })
    hookState.current = { ...hookState.current, restOfDay: [p] }
    render(<PlayerPage />)

    const rowButton = screen.getByText('Короткая передача').closest('button')!
    expect(rowButton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Общие')).toBeNull()

    fireEvent.click(rowButton)
    expect(rowButton.getAttribute('aria-expanded')).toBe('false')
  })

  it('показывает строку с описанием без рейтинга и постера', () => {
    const p = makeProgramme('p-3', 'Без рейтинга', { description: 'Только текст' })
    hookState.current = { ...hookState.current, restOfDay: [p] }
    render(<PlayerPage />)

    const rowButton = screen.getByText('Без рейтинга').closest('button')!
    fireEvent.click(rowButton)

    expect(screen.getByText('Только текст')).toBeTruthy()
  })
})
