// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChannelListPanel, ChannelPreview } from './ChannelListPanel'
import { useChannels } from '../store/channels'
import { useFavorites } from '../store/favorites'
import { useLang } from '../i18n'
import type { Channel, Programme } from '../api'

const ch1: Channel = {
  id: 'ch1', number: 1, name: 'Первый канал', category: 'Общедоступный', subjects: ['Общедоступный', 'Кино'],
  genre: 'Общие', hd: true, colorSeed: '1', streamUrl: 'u1',
}
const ch2: Channel = {
  id: 'ch2', number: 2, name: 'Второй канал', category: 'Кино', subjects: ['Кино'],
  genre: 'Кино', hd: false, colorSeed: '2', streamUrl: 'u2',
}
const ch3: Channel = {
  id: 'ch3', number: 3, name: 'Взрослый канал', category: 'Кино', subjects: ['Кино'],
  genre: 'Кино', hd: false, colorSeed: '3', streamUrl: 'u3', adult: true,
}
const ch4: Channel = {
  id: 'ch4', number: 4, name: 'Спорт канал', category: 'Спорт', subjects: ['Спорт'],
  genre: 'Спорт', hd: true, colorSeed: '4', streamUrl: 'u4',
}

const allChannels = [ch1, ch2, ch3, ch4]
const categories = ['Все', 'Избранное', 'HD', 'Кино', 'Спорт']

type Handle = { handleKey(key: string): boolean }

function setup(extra: {
  currentId?: string | null
  focusResetKey?: number
  open?: boolean
  channels?: Channel[]
  categories?: string[]
  playingProgramme?: Programme | null
} = {}) {
  const apiRef: { current: Handle | null } = { current: null }
  const onSelect = vi.fn()
  const onSelectProgramme = vi.fn()
  const onZoneChange = vi.fn()
  const props = {
    open: extra.open ?? true,
    apiRef: apiRef as never,
    onSelect,
    onSelectProgramme,
    onZoneChange,
    playingProgramme: extra.playingProgramme ?? null,
    currentId: extra.currentId ?? null,
    focusResetKey: extra.focusResetKey ?? 0,
  }
  const utils = render(<ChannelListPanel {...props} />)
  return { apiRef, onSelect, onSelectProgramme, onZoneChange, props, ...utils }
}

function epgDayKey(channelId: string, date: Date): string {
  return `${channelId}|${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function startOfDay(offset = 0): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

const k = (apiRef: { current: Handle | null }, key: string) => { let res = false; act(() => { res = apiRef.current!.handleKey(key) }); return res }

function rowIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row')!)
}

describe('ChannelListPanel — панель каналов', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'ru' })
    useChannels.setState({
      channels: allChannels,
      categories,
      epgByChannelDate: new Map(),
      epgSettled: new Set(),
      ensureEpg: vi.fn(),
    })
    useFavorites.setState({ ids: [] })
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('закрытая панель ничего не рендерит', () => {
    const { container } = setup({ open: false })
    expect(container.innerHTML).toBe('')
  })

  it('показывает категории, каналы без взрослых, номер и HD', () => {
    const { container } = setup()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByLabelText('Список каналов')).toBeTruthy()
    expect(rowIds(container)).toEqual(['ch1', 'ch2', 'ch4'])
    expect(screen.getByText('Первый канал')).toBeTruthy()
    expect(container.textContent).toContain('HD')
    // категории в ленте
    for (const cat of categories) {
      expect(container.querySelector(`[data-cat="${cat}"]`)).toBeTruthy()
    }
  })

  it('без списка категорий остаётся одна служебная «Все»', () => {
    useChannels.setState({ categories: [] })
    const { container } = setup()
    expect(container.querySelectorAll('[data-cat]').length).toBe(1)
    expect(container.querySelector('[data-cat="Все"]')).toBeTruthy()
    expect(rowIds(container)).toEqual(['ch1', 'ch2', 'ch4'])
  })

  it('фильтрует по HD, избранному, subjects и category', () => {
    useFavorites.setState({ ids: ['ch2'] })
    const { container } = setup()
    const cats = [...container.querySelectorAll('[data-cat]')]

    fireEvent.click(cats[1]) // Избранное
    expect(rowIds(container)).toEqual(['ch2'])

    fireEvent.click(cats[2]) // HD
    expect(rowIds(container)).toEqual(['ch1', 'ch4'])

    fireEvent.click(cats[3]) // Кино
    expect(rowIds(container)).toEqual(['ch1', 'ch2'])

    fireEvent.click(cats[4]) // Спорт
    expect(rowIds(container)).toEqual(['ch4'])
  })

  it('канал без subjects фильтруется по category', () => {
    const noSubjects = { ...ch2, id: 'ch5', name: 'Без subjects', subjects: undefined }
    const other = { ...ch2, id: 'ch6', name: 'Другая категория', category: 'Спорт', subjects: undefined }
    useChannels.setState({ channels: [noSubjects, other], categories })
    const { container } = setup()
    fireEvent.click(container.querySelector('[data-cat="Кино"]')!)
    expect(rowIds(container)).toEqual(['ch5'])
  })

  it('показывает «Ничего не найдено», если под фильтр ничего не подходит', () => {
    useChannels.setState({ channels: [ch3] })
    const { container } = setup()
    expect(container.querySelectorAll('[data-row]').length).toBe(0)
    expect(screen.getByText('Ничего не найдено')).toBeTruthy()
  })

  it('при открытии ставит курсор на текущий канал и сбрасывает его по focusResetKey', () => {
    const { apiRef, onSelect, rerender, props, container } = setup({ currentId: 'ch4' })
    // курсор на ch4 — OK выбирает его
    act(() => { apiRef.current!.handleKey('Enter') })
    expect(onSelect).toHaveBeenLastCalledWith(ch4)
    expect(container.querySelector('[data-row="ch4"]')!.className).toContain('ring-1')

    rerender(<ChannelListPanel {...props} currentId="ch2" focusResetKey={1} />)
    act(() => { apiRef.current!.handleKey('Enter') })
    expect(onSelect).toHaveBeenLastCalledWith(ch2)
  })

  it('если текущего канала нет в списке, курсор встаёт на первую строку', () => {
    const { apiRef, onSelect } = setup({ currentId: 'missing' })
    act(() => { apiRef.current!.handleKey('Enter') })
    expect(onSelect).toHaveBeenCalledWith(ch1)
  })

  it('↑↓ листает каналы с ограничением по краям', () => {
    const { apiRef, onSelect } = setup()
    expect(k(apiRef, 'ArrowUp')).toBe(true)
    act(() => { apiRef.current!.handleKey('Enter') })
    expect(onSelect).toHaveBeenLastCalledWith(ch1)

    k(apiRef, 'ArrowDown')
    k(apiRef, 'ArrowDown')
    k(apiRef, 'ArrowDown') // не выходим за последний
    k(apiRef, 'ArrowDown')
    act(() => { apiRef.current!.handleKey(' ') })
    expect(onSelect).toHaveBeenLastCalledWith(ch4)

    k(apiRef, 'ArrowUp')
    act(() => { apiRef.current!.handleKey(' ') })
    expect(onSelect).toHaveBeenLastCalledWith(ch2)
  })

  it('← открывает категории, ↑↓ листают категории, → возвращает к каналам', () => {
    useFavorites.setState({ ids: ['ch2'] })
    const { apiRef, onSelect, container } = setup()
    expect(k(apiRef, 'ArrowLeft')).toBe(true)
    expect(container.querySelector('[data-cat="Все"]')!.className).toContain('ring-2')

    k(apiRef, 'ArrowUp') // остаёмся на первой
    k(apiRef, 'ArrowDown') // Все -> Избранное
    expect(container.querySelector('[data-cat="Избранное"]')!.className).toContain('ring-2')

    // OK в категориях только возвращает фокус к каналам, без выбора
    expect(k(apiRef, 'Enter')).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
    expect(container.querySelector('[data-row="ch2"]')!.className).toContain('ring-1')

    // снова категории: ↑↓ до последней, ArrowRight возвращает к каналам
    k(apiRef, 'ArrowLeft')
    k(apiRef, 'ArrowDown')
    k(apiRef, 'ArrowDown')
    k(apiRef, 'ArrowDown') // последняя категория
    expect(container.querySelector('[data-cat="Спорт"]')!.className).toContain('ring-2')
    expect(k(apiRef, 'ArrowRight')).toBe(true)
    expect(container.querySelector('[data-row="ch4"]')!.className).toContain('ring-1')

    k(apiRef, 'ArrowLeft')
    expect(k(apiRef, ' ')).toBe(true)
    expect(container.querySelector('[data-row="ch4"]')!.className).toContain('ring-1')
  })

  it('возвращает false для необработанных клавиш в обеих зонах', () => {
    const { apiRef } = setup()
    expect(apiRef.current!.handleKey('Escape')).toBe(false)
    k(apiRef, 'ArrowLeft')
    expect(apiRef.current!.handleKey('Escape')).toBe(false)
  })

  it('OK на пустом списке не вызывает onSelect', () => {
    useChannels.setState({ channels: [ch3] })
    const { apiRef, onSelect } = setup()
    expect(k(apiRef, 'Enter')).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('клик по строке выбирает канал и возвращает фокус к каналам', () => {
    const { onSelect, container } = setup()
    fireEvent.click(container.querySelector('[data-row="ch2"]')!)
    expect(onSelect).toHaveBeenCalledWith(ch2)
    expect(container.querySelector('[data-row="ch2"]')!.className).toContain('ring-1')
  })

  it('клик по категории сбрасывает строку на первую и переводит фокус к каналам', () => {
    const { apiRef, onSelect, container } = setup()
    k(apiRef, 'ArrowDown')
    fireEvent.click(container.querySelector('[data-cat="Кино"]')!)
    act(() => { apiRef.current!.handleKey('Enter') })
    expect(onSelect).toHaveBeenLastCalledWith(ch1)
  })

  it('перехватывает preventDefault для стрелок, Enter и пробела, пока панель открыта', () => {
    const { unmount } = setup()
    for (const key of ['ArrowDown', 'Enter', ' ']) {
      const e = new KeyboardEvent('keydown', { key, cancelable: true })
      window.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
    }
    const other = new KeyboardEvent('keydown', { key: 'a', cancelable: true })
    window.dispatchEvent(other)
    expect(other.defaultPrevented).toBe(false)

    unmount()
    const after = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('снимает handle при размонтировании и прокручивает активные строку и категорию', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { apiRef, unmount } = setup()
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'center' })
    expect(apiRef.current).not.toBeNull()

    scroll.mockClear()
    k(apiRef, 'ArrowDown')
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })

    unmount()
    expect(apiRef.current).toBeNull()
  })

  it('центрирует выбранную строку полями в половину высоты списка', () => {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 500 })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 60 })
    try {
      const { container } = setup()
      expect(screen.getByRole('dialog').className).toContain('pb-[2rem]')
      const list = container.querySelector('[data-row="ch1"]')!.parentElement!
      expect(list.style.paddingTop).toBe('220px')
      expect(list.style.paddingBottom).toBe('220px')
    } finally {
      delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
      delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight
    }
  })

  it('→ в списке каналов открывает компактную панель передач, ← возвращает к каналам', () => {
    const now = Date.now()
    const today = startOfDay()
    const yesterday = startOfDay(-1)
    const pYest: Programme = {
      id: 'p-yest', channelId: 'ch1', title: 'Вчерашняя', genre: '',
      start: yesterday.getTime() + 20 * 3_600_000, stop: yesterday.getTime() + 21 * 3_600_000,
    }
    const pPast: Programme = {
      id: 'p-past', channelId: 'ch1', title: 'Прошедшая', genre: '',
      start: now - 3 * 3_600_000, stop: now - 2 * 3_600_000,
    }
    const pNow: Programme = {
      id: 'p-now', channelId: 'ch1', title: 'Текущая', genre: '',
      start: now - 30 * 60_000, stop: now + 30 * 60_000,
    }
    const pFuture: Programme = {
      id: 'p-future', channelId: 'ch1', title: 'Будущая', genre: '',
      start: now + 3_600_000, stop: now + 2 * 3_600_000,
    }
    const prevKey = epgDayKey('ch1', yesterday)
    const todayKey = epgDayKey('ch1', today)
    useChannels.setState({
      epgByChannelDate: new Map([
        [prevKey, { channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [pYest] }],
        [todayKey, { channelId: 'ch1', dateStart: today.getTime(), programmes: [pPast, pNow, pFuture] }],
      ]),
      epgSettled: new Set([prevKey, todayKey]),
      ensureEpg: vi.fn(),
    })

    const { apiRef, container, onSelectProgramme, onZoneChange } = setup()
    expect(k(apiRef, 'ArrowRight')).toBe(true)

    const schedule = screen.getByRole('dialog', { name: 'Программа канала' })
    expect(schedule.className).toContain('left-[30%]')
    expect(schedule.className).toContain('w-[32%]')
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    expect(onZoneChange).toHaveBeenLastCalledWith('programmes')
    expect(screen.getByText('Вчера')).toBeTruthy()
    expect(screen.getByText('Сегодня')).toBeTruthy()
    expect(screen.queryByText('Будущая')).toBeNull()
    // курсор сразу на передаче, которая идёт сейчас
    expect(container.querySelector('[data-programme="p-now"]')!.className).toContain('ring-1')
    expect(container.querySelector('[data-programme="p-past"]')!.className).not.toContain('ring-1')

    expect(k(apiRef, 'ArrowUp')).toBe(true)
    expect(container.querySelector('[data-programme="p-past"]')!.className).toContain('ring-1')
    expect(onSelectProgramme).not.toHaveBeenCalled()

    // ← закрывает панель программ и оставляет список каналов
    expect(k(apiRef, 'ArrowLeft')).toBe(true)
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    expect(onZoneChange).toHaveBeenLastCalledWith('channels')
  })

  it('OK в панели передач выбирает прошедшую передачу, «назад» сначала закрывает панель', () => {
    const now = Date.now()
    const today = startOfDay()
    const pPast: Programme = {
      id: 'p-past', channelId: 'ch1', title: 'Прошедшая', genre: '',
      start: now - 3 * 3_600_000, stop: now - 2 * 3_600_000,
    }
    const pNow: Programme = {
      id: 'p-now', channelId: 'ch1', title: 'Текущая', genre: '',
      start: now - 30 * 60_000, stop: now + 30 * 60_000,
    }
    const todayKey = epgDayKey('ch1', today)
    const yesterday = startOfDay(-1)
    const prevKey = epgDayKey('ch1', yesterday)
    useChannels.setState({
      epgByChannelDate: new Map([
        [prevKey, { channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [] }],
        [todayKey, { channelId: 'ch1', dateStart: today.getTime(), programmes: [pPast, pNow] }],
      ]),
      epgSettled: new Set([prevKey, todayKey]),
      ensureEpg: vi.fn(),
    })

    const { apiRef, container, onSelectProgramme } = setup()
    k(apiRef, 'ArrowRight')
    // по умолчанию курсор на текущей, ↑ переводит на прошедшую
    k(apiRef, 'ArrowUp')
    expect(k(apiRef, 'Enter')).toBe(true)
    expect(onSelectProgramme).toHaveBeenCalledWith(ch1, pPast)

    // клик по другой передаче тоже выбирает её
    fireEvent.click(container.querySelector('[data-programme="p-now"]')!)
    expect(onSelectProgramme).toHaveBeenLastCalledWith(ch1, pNow)

    // «назад» из программ возвращает к списку каналов, а не закрывает его
    expect(k(apiRef, 'Escape')).toBe(true)
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Список каналов' })).toBeTruthy()
    expect(k(apiRef, 'Escape')).toBe(false)
  })

  it('при повторном открытии выделяет воспроизводимую запись из архива, а не эфирную передачу', () => {
    const now = Date.now()
    const today = startOfDay()
    const yesterday = startOfDay(-1)
    const live: Programme = {
      id: 'live', channelId: 'ch1', title: 'В эфире', genre: '',
      start: now - 30 * 60_000, stop: now + 30 * 60_000,
    }
    const archive: Programme = {
      id: 'archive', channelId: 'ch1', title: 'Из архива', genre: '',
      start: now - 3 * 3_600_000, stop: now - 2 * 3_600_000,
    }
    const prevKey = epgDayKey('ch1', yesterday)
    const todayKey = epgDayKey('ch1', today)
    useChannels.setState({
      epgByChannelDate: new Map([
        [prevKey, { channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [] }],
        [todayKey, { channelId: 'ch1', dateStart: today.getTime(), programmes: [archive, live] }],
      ]),
      epgSettled: new Set([prevKey, todayKey]),
      ensureEpg: vi.fn(),
    })

    const { apiRef, container } = setup({ playingProgramme: archive, currentId: 'ch1' })
    k(apiRef, 'ArrowRight')
    expect(container.querySelector('[data-programme="archive"]')!.className).toContain('ring-1')
    expect(container.querySelector('[data-programme="live"]')!.className).not.toContain('ring-1')
  })

  it('при открытии программ запрашивает вчера и сегодня и показывает загрузку до ответа', () => {
    const ensureEpg = vi.fn()
    useChannels.setState({ ensureEpg })
    const { apiRef } = setup()
    k(apiRef, 'ArrowRight')

    const dates = ensureEpg.mock.calls.map((c) => (c[1] as Date).getDate())
    expect(ensureEpg).toHaveBeenCalledTimes(2)
    expect(ensureEpg).toHaveBeenCalledWith(ch1, expect.any(Date))
    expect(dates).toContain(startOfDay().getDate())
    expect(dates).toContain(startOfDay(-1).getDate())
    expect(screen.getByText('Загрузка программы…')).toBeTruthy()

    const now = Date.now()
    const today = startOfDay()
    const yesterday = startOfDay(-1)
    const p: Programme = {
      id: 'p1', channelId: 'ch1', title: 'Архивная', genre: '',
      start: now - 3_600_000, stop: now - 1_800_000,
    }
    act(() => {
      useChannels.setState({
        epgByChannelDate: new Map([
          [epgDayKey('ch1', today), { channelId: 'ch1', dateStart: today.getTime(), programmes: [p] }],
        ]),
        epgSettled: new Set([epgDayKey('ch1', today), epgDayKey('ch1', yesterday)]),
      })
    })
    expect(screen.queryByText('Загрузка программы…')).toBeNull()
    expect(screen.getByText('Архивная')).toBeTruthy()
  })

  it('если программ канала нет, показывает «Программа недоступна»', () => {
    const today = startOfDay()
    const yesterday = startOfDay(-1)
    const prevKey = epgDayKey('ch1', yesterday)
    const todayKey = epgDayKey('ch1', today)
    useChannels.setState({
      epgByChannelDate: new Map([
        [prevKey, { channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [] }],
        [todayKey, { channelId: 'ch1', dateStart: today.getTime(), programmes: [] }],
      ]),
      epgSettled: new Set([prevKey, todayKey]),
      ensureEpg: vi.fn(),
    })
    const { apiRef } = setup()
    k(apiRef, 'ArrowRight')
    expect(screen.getByText('Программа недоступна')).toBeTruthy()
  })

  it('на пустом списке каналов → не открывает панель программ', () => {
    useChannels.setState({ channels: [ch3] })
    const { apiRef } = setup()
    expect(k(apiRef, 'ArrowRight')).toBe(false)
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
  })

  it('при клике по категории или выбору канала панель программ закрывается', () => {
    const today = startOfDay()
    const yesterday = startOfDay(-1)
    const prevKey = epgDayKey('ch1', yesterday)
    const todayKey = epgDayKey('ch1', today)
    useChannels.setState({
      epgByChannelDate: new Map([
        [prevKey, { channelId: 'ch1', dateStart: yesterday.getTime(), programmes: [] }],
        [todayKey, { channelId: 'ch1', dateStart: today.getTime(), programmes: [] }],
      ]),
      epgSettled: new Set([prevKey, todayKey]),
      ensureEpg: vi.fn(),
    })
    const { apiRef, container } = setup()
    k(apiRef, 'ArrowRight')
    expect(screen.getByRole('dialog', { name: 'Программа канала' })).toBeTruthy()
    fireEvent.click(container.querySelector('[data-cat="Кино"]')!)
    expect(screen.queryByRole('dialog', { name: 'Программа канала' })).toBeNull()
  })

  it('запускает бегущую строку у выбранного длинного названия и останавливает при уходе фокуса', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 100, configurable: true })
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 400, height: 20, top: 0, left: 0, right: 400, bottom: 20, x: 0, y: 0, toJSON() {},
    } as DOMRect)
    let roCb: (() => void) | null = null
    const OriginalRO = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(cb: () => void) { roCb = cb }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver

    try {
      const { container } = setup()
      await waitFor(() => {
        expect(container.querySelector('.tv-marquee')).toBeTruthy()
      })
      const marquee = container.querySelector('.tv-marquee') as HTMLElement
      expect(marquee.style.getPropertyValue('--marquee-shift')).toBe('-435.2px')
      expect(marquee.querySelectorAll('span').length).toBe(2)
      expect(roCb).toBeTruthy()

      // повторное измерение по ResizeObserver: короткий текст отключает анимацию
      rect.mockReturnValue({
        width: 90, height: 20, top: 0, left: 0, right: 90, bottom: 20, x: 0, y: 0, toJSON() {},
      } as DOMRect)
      act(() => { roCb!() })
      expect(container.querySelector('.tv-marquee')).toBeNull()

      // соседняя строка без фокуса обрезается многоточием, а не бежит
      expect(container.querySelector('.truncate')).toBeTruthy()
    } finally {
      globalThis.ResizeObserver = OriginalRO
      delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
    }
  })

  it('без ResizeObserver измеряет текст один раз', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 100, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 400, height: 20, top: 0, left: 0, right: 400, bottom: 20, x: 0, y: 0, toJSON() {},
    } as DOMRect)
    const OriginalRO = globalThis.ResizeObserver
    // @ts-expect-error проверяем ветку без ResizeObserver
    globalThis.ResizeObserver = undefined
    try {
      const { container } = setup()
      await waitFor(() => expect(container.querySelector('.tv-marquee')).toBeTruthy())
    } finally {
      globalThis.ResizeObserver = OriginalRO
      delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
    }
  })
})

describe('ChannelPreview — превью выбранного канала', () => {
  const now: Programme = {
    id: 'p1', channelId: 'ch1', title: 'Новости', genre: 'Новости',
    start: 1_700_000_000_000, stop: 1_700_003_600_000,
    description: 'Свежие новости дня',
  }

  it('показывает канал, номер, категорию, передачу и описание', () => {
    const { container } = render(<ChannelPreview channel={ch1} now={now} />)
    expect(container.textContent).toContain('Первый канал')
    expect(container.textContent).toContain('1 · Общедоступный')
    expect(container.textContent).toContain('Новости')
    expect(container.textContent).toContain('Свежие новости дня')
  })

  it('без программы показывает подпись «Каналы», без описания — не рисует его', () => {
    const { container, rerender } = render(<ChannelPreview channel={ch2} />)
    expect(container.textContent).toContain('Каналы')

    rerender(<ChannelPreview channel={ch2} now={{ ...now, description: undefined }} />)
    expect(container.textContent).toContain('Новости')
    expect(container.textContent).not.toContain('Свежие новости дня')
  })
})
