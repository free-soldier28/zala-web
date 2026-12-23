// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TvMenu } from './TvMenu'
import { useLang } from '../i18n'
import { useTheme } from '../store/theme'
import { useTvMode } from './mode'

type Handle = { handleKey(key: string): boolean }

function renderStatic(extra: { onExitApp?: () => void } = {}) {
  return renderToStaticMarkup(
    createElement(TvMenu, {
      open: true,
      apiRef: { current: null },
      onToggleFullscreen() {},
      onOpenPairing() {},
      ...extra,
    }),
  )
}

function setup(extra: {
  open?: boolean
  fullscreen?: boolean
  onToggleFullscreen?: () => void
  onOpenPairing?: () => void
  onOpenUpdate?: () => void
  onExitApp?: () => void
} = {}) {
  const apiRef: { current: Handle | null } = { current: null }
  const onToggleFullscreen = extra.onToggleFullscreen ?? vi.fn()
  const onOpenPairing = extra.onOpenPairing ?? vi.fn()
  const onOpenUpdate = extra.onOpenUpdate ?? vi.fn()
  const props = {
    open: extra.open ?? true,
    apiRef: apiRef as never,
    fullscreen: extra.fullscreen ?? false,
    onToggleFullscreen,
    onOpenPairing,
    onOpenUpdate,
    onExitApp: extra.onExitApp,
  }
  const utils = render(createElement(TvMenu, props))
  const rerender = (next: Partial<typeof props>) => utils.rerender(createElement(TvMenu, { ...props, ...next }))
  return { ...utils, apiRef, onToggleFullscreen, onOpenPairing, onOpenUpdate, props, rerender }
}

function press(apiRef: { current: Handle | null }, key: string): boolean {
  let res = false
  act(() => { res = apiRef.current!.handleKey(key) })
  return res
}

function selectedLabel(container: HTMLElement): string | null {
  const active = [...container.querySelectorAll('[role="menuitem"]')].find((b) => b.className.includes('bg-ink-1 font-semibold text-surface'))
  return active?.textContent ?? null
}

function moveTo(apiRef: { current: Handle | null }, steps: number): void {
  for (let i = 0; i < steps; i++) press(apiRef, 'ArrowDown')
}

describe('TvMenu — пункты сопряжения и обновления', () => {
  it('показывает «Сопряжение с HA» и «Обновление» в меню телевизора', () => {
    const html = renderStatic()
    expect(html).toContain('Сопряжение с HA')
    expect(html).toContain('Обновление')
    expect(html).toContain('role="menu"')
    expect(html).toContain('Проверка пульта')
  })

  it('не показывает «Закрыть приложение» без нативного моста', () => {
    expect(renderStatic()).not.toContain('Закрыть приложение')
  })

  it('показывает «Закрыть приложение» в нативной обёртке', () => {
    expect(renderStatic({ onExitApp() {} })).toContain('Закрыть приложение')
  })

  it('на телевизоре не показывает пункт «Обычный интерфейс»', () => {
    const w = window as unknown as { ZalaNative?: unknown }
    Object.defineProperty(window, 'ZalaNative', { value: {}, configurable: true, writable: true })
    try {
      expect(renderStatic()).not.toContain('Обычный интерфейс')
    } finally {
      delete w.ZalaNative
    }
  })
})

describe('TvMenu — навигация и действия', () => {
  beforeEach(() => {
    localStorage.clear()
    window.location.hash = ''
    useLang.setState({ lang: 'ru' })
    useTheme.setState({ dark: true })
    useTvMode.setState({ mode: 'auto' })
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('закрытое меню ничего не рендерит и не отдаёт handle', () => {
    const { container, apiRef } = setup({ open: false })
    expect(container.innerHTML).toBe('')
    expect(apiRef.current).toBeNull()
  })

  it('отдаёт handle при открытии и снимает его при закрытии и размонтировании', () => {
    const { apiRef, rerender, unmount } = setup()
    expect(apiRef.current).not.toBeNull()
    expect(press(apiRef, 'ArrowDown')).toBe(true)

    rerender({ open: false })
    expect(apiRef.current).toBeNull()

    rerender({ open: true })
    expect(apiRef.current).not.toBeNull()
    unmount()
    expect(apiRef.current).toBeNull()
  })

  it('↑↓ листают пункты по кругу, неизвестные клавиши не обрабатываются', () => {
    const { container, apiRef } = setup()
    expect(selectedLabel(container)).toBe('Программа')
    expect(press(apiRef, 'ArrowUp')).toBe(true)
    expect(selectedLabel(container)).toBe('Обычный интерфейс')
    expect(press(apiRef, 'ArrowDown')).toBe(true)
    expect(selectedLabel(container)).toBe('Программа')
    expect(press(apiRef, 'ArrowDown')).toBe(true)
    expect(selectedLabel(container)).toBe('Язык: RU')
    expect(press(apiRef, 'Escape')).toBe(false)
    expect(press(apiRef, 'ArrowLeft')).toBe(false)
  })

  it('OK открывает программу передач и проверку пульта через hash', () => {
    const { apiRef } = setup()
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(window.location.hash).toBe('#/epg')

    window.location.hash = ''
    moveTo(apiRef, 6)
    expect(press(apiRef, ' ')).toBe(true)
    expect(window.location.hash).toBe('#/tv-probe')
  })

  it('пункт «Язык» перебирает языки по кругу и обновляет подпись', () => {
    const { container, apiRef } = setup()
    moveTo(apiRef, 1)
    expect(selectedLabel(container)).toBe('Язык: RU')

    expect(press(apiRef, 'Enter')).toBe(true)
    expect(useLang.getState().lang).toBe('en')
    expect(container.textContent).toContain('Language: EN')

    press(apiRef, 'Enter')
    expect(useLang.getState().lang).toBe('be')
    expect(container.textContent).toContain('Мова: BE')

    press(apiRef, 'Enter')
    expect(useLang.getState().lang).toBe('ru')
    expect(container.textContent).toContain('Язык: RU')
  })

  it('пункт «Тема» переключает тему и подпись', () => {
    const { container, apiRef } = setup()
    moveTo(apiRef, 2)
    expect(container.textContent).toContain('Тема: тёмная')

    expect(press(apiRef, 'Enter')).toBe(true)
    expect(useTheme.getState().dark).toBe(false)
    expect(container.textContent).toContain('Тема: светлая')

    press(apiRef, 'Enter')
    expect(useTheme.getState().dark).toBe(true)
  })

  it('пункт «Полный экран» вызывает onToggleFullscreen и показывает галочку', () => {
    const { container, apiRef, rerender, onToggleFullscreen } = setup()
    moveTo(apiRef, 3)
    expect(selectedLabel(container)).toBe('Полный экран')
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(onToggleFullscreen).toHaveBeenCalledTimes(1)

    rerender({ fullscreen: true })
    expect(container.textContent).toContain('Полный экран ✓')
  })

  it('пункты сопряжения и обновления вызывают свои колбэки', () => {
    const { apiRef, onOpenPairing, onOpenUpdate } = setup()
    moveTo(apiRef, 4)
    press(apiRef, 'Enter')
    expect(onOpenPairing).toHaveBeenCalledTimes(1)

    moveTo(apiRef, 1)
    press(apiRef, 'Enter')
    expect(onOpenUpdate).toHaveBeenCalledTimes(1)
  })

  it('пункт «Обычный интерфейс» включает desktop-режим и ведёт в плеер', () => {
    const { apiRef } = setup()
    moveTo(apiRef, 7)
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(useTvMode.getState().mode).toBe('desktop')
    expect(window.location.hash).toBe('#/player')
  })

  it('пункт «Закрыть приложение» появляется только с onExitApp и вызывает его', () => {
    const onExitApp = vi.fn()
    const { container, apiRef } = setup({ onExitApp })
    expect(container.querySelectorAll('[role="menuitem"]').length).toBe(9)
    moveTo(apiRef, 8)
    expect(selectedLabel(container)).toBe('Закрыть приложение')
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(onExitApp).toHaveBeenCalledTimes(1)
  })

  it('без onExitApp пунктов восемь и переход через последний зацикливается', () => {
    const { container, apiRef } = setup()
    expect(container.querySelectorAll('[role="menuitem"]').length).toBe(8)
    moveTo(apiRef, 7)
    expect(selectedLabel(container)).toBe('Обычный интерфейс')
    press(apiRef, 'ArrowDown')
    expect(selectedLabel(container)).toBe('Программа')
  })

  it('клик по пункту меню выполняет действие', () => {
    const onOpenPairing = vi.fn()
    const { container } = setup({ onOpenPairing })
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
    fireEvent.click(buttons[4])
    expect(onOpenPairing).toHaveBeenCalledTimes(1)
    fireEvent.click(buttons[0])
    expect(window.location.hash).toBe('#/epg')
  })

  it('повторное открытие сбрасывает курсор на первый пункт', () => {
    const { container, apiRef, rerender } = setup()
    moveTo(apiRef, 3)
    expect(selectedLabel(container)).toBe('Полный экран')

    rerender({ open: false })
    rerender({ open: true })
    expect(selectedLabel(container)).toBe('Программа')
  })

  it('прокручивает активный пункт в зону видимости', () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    const { apiRef } = setup()
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
    const before = scroll.mock.calls.length
    press(apiRef, 'ArrowDown')
    expect(scroll.mock.calls.length).toBeGreaterThan(before)
  })

  it('с настройками по умолчанию пункты сопряжения и обновления безопасно ничего не делают', () => {
    const apiRef: { current: Handle | null } = { current: null }
    const onToggleFullscreen = vi.fn()
    const { container } = render(createElement(TvMenu, { open: true, apiRef: apiRef as never, onToggleFullscreen }))
    expect(container.textContent).not.toContain('Полный экран ✓')
    moveTo(apiRef, 4)
    expect(press(apiRef, 'Enter')).toBe(true)
    moveTo(apiRef, 1)
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(onToggleFullscreen).not.toHaveBeenCalled()
  })

  it('не вешает собственный window-listener: клавиши не обрабатываются дважды', () => {
    const onOpenPairing = vi.fn()
    const { apiRef, container } = setup({ onOpenPairing })
    const before = selectedLabel(container)
    const e1 = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true })
    act(() => { window.dispatchEvent(e1) })
    expect(selectedLabel(container)).toBe(before)
    expect(e1.defaultPrevented).toBe(false)

    const e2 = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
    act(() => { window.dispatchEvent(e2) })
    expect(onOpenPairing).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
    // handleKey при этом срабатывает ровно один раз
    press(apiRef, 'Enter')
    expect(window.location.hash).toBe('#/epg')
  })
})
