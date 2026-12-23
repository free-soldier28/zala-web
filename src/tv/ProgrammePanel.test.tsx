// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgrammePanel } from './ProgrammePanel'
import type { Programme } from '../api'

const HOUR = 3_600_000

function makeProgrammes(base = Date.now()): Programme[] {
  return [
    { id: 'p1', channelId: 'ch1', title: 'Прошедшая', genre: 'Кино', start: base - 2 * HOUR, stop: base - HOUR },
    { id: 'p2', channelId: 'ch1', title: 'Текущая', genre: 'Кино', start: base - HOUR, stop: base + HOUR, ageRating: 12 },
    { id: 'p3', channelId: 'ch1', title: 'Следующая', genre: 'Кино', start: base + HOUR, stop: base + 2 * HOUR },
  ]
}

type Handle = { handleKey(key: string): boolean }

function setup(programmes = makeProgrammes()) {
  const apiRef: { current: Handle | null } = { current: null }
  const onSelect = vi.fn()
  const utils = render(<ProgrammePanel programmes={programmes} apiRef={apiRef as never} onSelect={onSelect} />)
  return { apiRef, onSelect, ...utils }
}

const key = (apiRef: { current: Handle | null }, k: string) => { let res = false; act(() => { res = apiRef.current!.handleKey(k) }); return res }

describe('ProgrammePanel — список передач канала', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('рисует диалог, передачи, возрастной рейтинг и признаки «прошла/сейчас»', () => {
    const programmes = makeProgrammes()
    setup(programmes)
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Программа канала')
    expect(screen.getByText('Прошедшая')).toBeTruthy()
    expect(screen.getByText('Текущая')).toBeTruthy()
    expect(screen.getByText('Следующая')).toBeTruthy()
    expect(screen.getByText('12+')).toBeTruthy()

    const buttons = screen.getAllByRole('button')
    // первая (прошедшая) передача выбрана, её время приглушено
    expect(buttons[0].className).toContain('bg-white/15')
    expect(buttons[0].querySelector('span')!.className).toContain('text-white/40')
    expect(buttons[0].textContent).toContain('Прошедшая')
    // у текущей передачи — точка эфира, у будущей её нет
    expect(buttons[1].querySelector('.bg-live')).toBeTruthy()
    expect(buttons[2].querySelector('.bg-live')).toBeNull()
    expect(buttons[1].textContent).toContain('12+')
  })

  it('при пустом списке показывает «Программа недоступна»', () => {
    setup([])
    expect(screen.getByText('Программа недоступна')).toBeTruthy()
    expect(screen.queryAllByRole('button').length).toBe(0)
  })

  it('↑↓ двигает курсор с ограничением по краям', () => {
    const { apiRef, onSelect } = setup()
    expect(key(apiRef, 'ArrowUp')).toBe(true) // на первой — остаёмся на первой
    expect(key(apiRef, 'Enter')).toBe(true)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))

    key(apiRef, 'ArrowDown')
    key(apiRef, 'ArrowDown')
    key(apiRef, 'ArrowDown') // дальше последнего не уходит
    key(apiRef, 'ArrowUp')
    key(apiRef, 'Enter')
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'p2' }))
  })

  it('OK/пробел выбирает передачу, неизвестная клавиша не обрабатывается', () => {
    const { apiRef, onSelect } = setup()
    expect(apiRef.current!.handleKey('Escape')).toBe(false)
    expect(key(apiRef, ' ')).toBe(true)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ title: 'Прошедшая' }))
  })

  it('на пустом списке OK ничего не выбирает', () => {
    const { apiRef, onSelect } = setup([])
    expect(key(apiRef, 'Enter')).toBe(true)
    expect(key(apiRef, 'ArrowDown')).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('клик по передаче вызывает onSelect', () => {
    const { onSelect } = setup()
    fireEvent.click(screen.getByText('Следующая'))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p3' }))
  })

  it('сбрасывает курсор на первую передачу при смене списка', () => {
    const first = makeProgrammes()
    const { apiRef, onSelect, rerender } = setup(first)
    key(apiRef, 'ArrowDown')
    key(apiRef, 'ArrowDown')
    const next = makeProgrammes()
    rerender(<ProgrammePanel programmes={next} apiRef={apiRef as never} onSelect={onSelect} />)
    key(apiRef, 'Enter')
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it('снимает handle при размонтировании и прокручивает курсор в область видимости', () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    const { apiRef, unmount } = setup()
    expect(scroll).toHaveBeenCalled()
    unmount()
    expect(apiRef.current).toBeNull()
  })
})
