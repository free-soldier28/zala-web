// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PairingPanel } from './PairingPanel'
import { useLang } from '../i18n'

function makeBridge(paired = false) {
  let isPaired = paired
  const bridge = {
    setPairingCode: vi.fn(),
    clearPairingCode: vi.fn(),
    isPaired: vi.fn(() => isPaired),
    reportState: vi.fn(),
    reportCatalog: vi.fn(),
  }
  return {
    bridge,
    setPaired(v: boolean) { isPaired = v },
  }
}

function installBridge(bridge: unknown): void {
  ;(window as unknown as { ZalaNative?: unknown }).ZalaNative = bridge
}

type PairHooks = { __zalaPaired?: () => void; __zalaUnpaired?: () => void }
const hooks = () => window as unknown as PairHooks

describe('PairingPanel — окно сопряжения по коду', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'ru' })
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    delete hooks().__zalaPaired
    delete hooks().__zalaUnpaired
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    delete hooks().__zalaPaired
    delete hooks().__zalaUnpaired
  })

  it('закрытое окно ничего не рисует', () => {
    expect(renderToStaticMarkup(createElement(PairingPanel, { open: false, onClose() {} }))).toBe('')
  })

  it('показывает заголовок, подпись кода, ожидание и подсказку закрытия', () => {
    const html = renderToStaticMarkup(createElement(PairingPanel, { open: true, onClose() {} }))
    expect(html).toContain('Сопряжение с Home Assistant')
    expect(html).toContain('Временный код')
    expect(html).toContain('Ожидание подключения…')
    expect(html).toContain('OK или «назад» — закрыть')
    expect(html).toContain('role="dialog"')
  })

  it('без нативного моста объясняет, что код работает только в приложении', () => {
    render(createElement(PairingPanel, { open: true, onClose() {} }))
    expect(screen.getByText(/Сопряжение по коду работает в Android TV приложении/)).toBeTruthy()
    expect(screen.queryByText('Временный код')).toBeNull()
    expect(hooks().__zalaPaired).toBeUndefined()
    expect(hooks().__zalaUnpaired).toBeUndefined()
  })

  it('в нативном приложении генерирует шестизначный код и передаёт его мосту', () => {
    const { bridge } = makeBridge(false)
    installBridge(bridge)
    render(createElement(PairingPanel, { open: true, onClose() {} }))

    expect(bridge.setPairingCode).toHaveBeenCalledTimes(1)
    const code = bridge.setPairingCode.mock.calls[0][0] as string
    expect(code).toMatch(/^\d{6}$/)
    expect(screen.getByText(code)).toBeTruthy()
    expect(screen.getByText('Ожидание подключения…')).toBeTruthy()
    expect(bridge.isPaired).toHaveBeenCalled()
    expect(typeof hooks().__zalaPaired).toBe('function')
    expect(typeof hooks().__zalaUnpaired).toBe('function')
  })

  it('сразу показывает подключение, если устройство уже сопряжено', () => {
    const { bridge } = makeBridge(true)
    installBridge(bridge)
    render(createElement(PairingPanel, { open: true, onClose() {} }))
    expect(screen.getByText('Подключено ✓')).toBeTruthy()
  })

  it('реагирует на события paired/unpaired от нативного моста', () => {
    const { bridge } = makeBridge(false)
    installBridge(bridge)
    render(createElement(PairingPanel, { open: true, onClose() {} }))

    act(() => { hooks().__zalaPaired!() })
    expect(screen.getByText('Подключено ✓')).toBeTruthy()

    act(() => { hooks().__zalaUnpaired!() })
    expect(screen.getByText('Ожидание подключения…')).toBeTruthy()
  })

  it('опрашивает isPaired раз в секунду по таймеру', () => {
    vi.useFakeTimers()
    const state = makeBridge(false)
    installBridge(state.bridge)
    render(createElement(PairingPanel, { open: true, onClose() {} }))
    const initialCalls = state.bridge.isPaired.mock.calls.length

    act(() => { vi.advanceTimersByTime(1000) })
    expect(state.bridge.isPaired.mock.calls.length).toBe(initialCalls + 1)

    state.setPaired(true)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByText('Подключено ✓')).toBeTruthy()
  })

  it('кнопка закрытия вызывает onClose', () => {
    const { bridge } = makeBridge(false)
    installBridge(bridge)
    const onClose = vi.fn()
    render(createElement(PairingPanel, { open: true, onClose }))
    fireEvent.click(screen.getByText('OK или «назад» — закрыть'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('при закрытии останавливает таймер, очищает код и снимает обработчики', () => {
    vi.useFakeTimers()
    const state = makeBridge(false)
    installBridge(state.bridge)
    const onClose = vi.fn()
    const { unmount, rerender } = render(createElement(PairingPanel, { open: true, onClose }))

    rerender(createElement(PairingPanel, { open: false, onClose }))
    expect(state.bridge.clearPairingCode).toHaveBeenCalledTimes(1)
    expect(hooks().__zalaPaired).toBeUndefined()
    expect(hooks().__zalaUnpaired).toBeUndefined()
    const callsAfterClose = state.bridge.isPaired.mock.calls.length
    act(() => { vi.advanceTimersByTime(5000) })
    expect(state.bridge.isPaired.mock.calls.length).toBe(callsAfterClose)
    unmount()
  })

  it('повторное открытие заново задаёт код', () => {
    const { bridge } = makeBridge(false)
    installBridge(bridge)
    const onClose = vi.fn()
    const { rerender } = render(createElement(PairingPanel, { open: true, onClose }))
    rerender(createElement(PairingPanel, { open: false, onClose }))
    rerender(createElement(PairingPanel, { open: true, onClose }))
    expect(bridge.setPairingCode).toHaveBeenCalledTimes(2)
    expect(bridge.clearPairingCode).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/^\d{6}$/)).toBeTruthy()
  })

  it('не удаляет чужие обработчики, установленные поверх', () => {
    const { bridge } = makeBridge(false)
    installBridge(bridge)
    const { unmount } = render(createElement(PairingPanel, { open: true, onClose() {} }))
    const foreign = () => {}
    hooks().__zalaPaired = foreign
    unmount()
    expect(hooks().__zalaPaired).toBe(foreign)
    expect(hooks().__zalaUnpaired).toBeUndefined()
  })
})
