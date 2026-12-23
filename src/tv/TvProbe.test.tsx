// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TvProbe } from './TvProbe'
import { useTvMode } from './mode'

function pressKey(key: string, init: { code?: string; keyCode?: number; repeat?: boolean } = {}) {
  const ev = new KeyboardEvent('keydown', {
    key,
    code: init.code ?? key,
    repeat: init.repeat ?? false,
    cancelable: true,
    bubbles: true,
  })
  if (init.keyCode !== undefined) Object.defineProperty(ev, 'keyCode', { value: init.keyCode })
  act(() => {
    window.dispatchEvent(ev)
  })
  return ev
}

describe('TvProbe — диагностическая страница', () => {
  const navigate = vi.fn()

  beforeEach(() => {
    navigate.mockReset()
    useTvMode.setState({ mode: 'auto' })
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('показывает заголовок, подсказку выхода, таблицу данных и подсказки кнопок', () => {
    const { container } = render(<TvProbe navigate={navigate} />)
    expect(screen.getByText('Проверка пульта и экрана')).toBeTruthy()
    expect(screen.getByText('Удерживайте «назад» 3 секунды — вернуться к просмотру')).toBeTruthy()
    expect(screen.getByText('Viewport (CSS px)')).toBeTruthy()
    expect(screen.getByText('Фокус в странице')).toBeTruthy()
    expect(screen.getByText('body')).toBeTruthy()
    expect(screen.getByText('Нажимайте кнопки пульта — их коды появятся здесь')).toBeTruthy()
    expect(screen.getByText('key')).toBeTruthy()
    expect(container.textContent).toContain('…')
  })

  it('в режиме auto показывает обе кнопки смены интерфейса; TV включает desktop-режим', () => {
    render(<TvProbe navigate={navigate} />)
    const desktop = screen.getByText('Обычный интерфейс')

    fireEvent.click(desktop)
    expect(useTvMode.getState().mode).toBe('desktop')
    expect(navigate).toHaveBeenCalledWith('player')
  })

  it('на телевизоре не показывает кнопку обычного интерфейса', () => {
    const w = window as unknown as { ZalaNative?: unknown }
    Object.defineProperty(window, 'ZalaNative', { value: {}, configurable: true, writable: true })
    try {
      render(<TvProbe navigate={navigate} />)
      expect(screen.queryByText('Обычный интерфейс')).toBeNull()
      expect(screen.getByText('Вернуться к просмотру')).toBeTruthy()
    } finally {
      delete w.ZalaNative
    }
  })

  it('в режиме tv кнопка включения ТВ-интерфейса скрыта, в desktop — наоборот', () => {
    useTvMode.setState({ mode: 'tv' })
    const { rerender } = render(<TvProbe navigate={navigate} />)
    expect(screen.queryByText('Интерфейс под пульт')).toBeNull()
    expect(screen.getByText('Обычный интерфейс')).toBeTruthy()
    expect(screen.getByText('Вернуться к просмотру')).toBeTruthy()

    useTvMode.setState({ mode: 'desktop' })
    rerender(<TvProbe navigate={navigate} />)
    expect(screen.getByText('Интерфейс под пульт')).toBeTruthy()
    expect(screen.queryByText('Обычный интерфейс')).toBeNull()

    fireEvent.click(screen.getByText('Интерфейс под пульт'))
    expect(useTvMode.getState().mode).toBe('tv')
    expect(navigate).toHaveBeenCalledWith('player')
  })

  it('кнопка «Вернуться к просмотру» ведёт в плеер', () => {
    render(<TvProbe navigate={navigate} />)
    fireEvent.click(screen.getByText('Вернуться к просмотру'))
    expect(navigate).toHaveBeenCalledWith('player')
  })

  it('логирует нажатия клавиш с кодами и распознанной кнопкой пульта', () => {
    const { container } = render(<TvProbe navigate={navigate} />)
    const ev = pressKey('ArrowDown', { code: 'ArrowDown', keyCode: 40 })
    expect(ev.defaultPrevented).toBe(true)

    pressKey('', { code: '', keyCode: 23 })
    const text = container.textContent
    expect(text).toContain('ArrowDown')
    expect(text).toContain('40')
    expect(text).toContain('down')
    expect(text).toContain('ok')
  })

  it('помечает repeat и хранит не больше восьми последних событий', () => {
    const { container } = render(<TvProbe navigate={navigate} />)
    pressKey('ArrowUp', { repeat: true })
    expect(container.textContent).toContain('✓')

    for (let i = 0; i < 9; i++) pressKey(`Key${i}`, { code: `Key${i}`, keyCode: 65 + i })
    const text = container.textContent ?? ''
    expect(text).not.toContain('ArrowUp')
    expect(text).toContain('Key8')
    expect(text).not.toContain('Key0')
  })

  it('логирует клики с округлёнными координатами', () => {
    const { container } = render(<TvProbe navigate={navigate} />)
    act(() => {
      window.dispatchEvent(new MouseEvent('click', { clientX: 10.4, clientY: 20.6, bubbles: true }))
    })
    expect(container.textContent).toContain('click 10,21')
  })

  it('обновляет строку фокуса при focusin', () => {
    const { container } = render(<TvProbe navigate={navigate} />)
    const button = document.createElement('button')
    button.textContent = 'Тестовая кнопка'
    document.body.appendChild(button)
    act(() => {
      button.focus()
      document.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(container.textContent).toContain('button «Тестовая кнопка»')
    button.remove()
  })

  it('удержание Escape три секунды возвращает в плеер, короткое нажатие — нет', () => {
    vi.useFakeTimers()
    render(<TvProbe navigate={navigate} />)

    const down = pressKey('Escape')
    expect(down.defaultPrevented).toBe(true)
    act(() => { vi.advanceTimersByTime(2999) })
    expect(navigate).not.toHaveBeenCalled()

    const up = new KeyboardEvent('keyup', { key: 'Escape', cancelable: true })
    act(() => { window.dispatchEvent(up) })
    expect(up.defaultPrevented).toBe(true)
    act(() => { vi.advanceTimersByTime(5000) })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('долгое удержание Escape срабатывает через 3 секунды, повторные keydown не сбрасывают таймер', () => {
    vi.useFakeTimers()
    render(<TvProbe navigate={navigate} />)

    pressKey('Escape')
    act(() => { vi.advanceTimersByTime(2000) })
    pressKey('Escape', { repeat: true })
    expect(navigate).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(navigate).toHaveBeenCalledWith('player')
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('повторное нажатие Escape перезапускает таймер выхода', () => {
    vi.useFakeTimers()
    render(<TvProbe navigate={navigate} />)

    pressKey('Escape')
    act(() => { vi.advanceTimersByTime(2000) })
    pressKey('Escape')
    act(() => { vi.advanceTimersByTime(2000) })
    expect(navigate).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(navigate).toHaveBeenCalledWith('player')
  })

  it('снимает таймер и слушатели при размонтировании', () => {
    vi.useFakeTimers()
    const { unmount } = render(<TvProbe navigate={navigate} />)
    pressKey('Escape')
    unmount()
    act(() => { vi.advanceTimersByTime(5000) })
    expect(navigate).not.toHaveBeenCalled()

    pressKey('ArrowDown')
    navigate.mockClear()
    act(() => { window.dispatchEvent(new MouseEvent('click', { clientX: 1, clientY: 1 })) })
    expect(navigate).not.toHaveBeenCalled()
  })
})
