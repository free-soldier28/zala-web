// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatePanel } from './UpdatePanel'
import { useLang } from '../i18n'

type StatusHook = (raw: unknown) => void

function makeBridge(over: Record<string, unknown> = {}) {
  return {
    setPairingCode: vi.fn(),
    clearPairingCode: vi.fn(),
    isPaired: vi.fn(() => false),
    reportState: vi.fn(),
    reportCatalog: vi.fn(),
    getVersionInfo: vi.fn(() => JSON.stringify({ versionCode: 5, versionName: '1.2.3' })),
    checkUpdate: vi.fn(),
    installUpdate: vi.fn(),
    ...over,
  }
}

function installBridge(bridge: unknown): void {
  ;(window as unknown as { ZalaNative?: unknown }).ZalaNative = bridge
}

function statusHook(): StatusHook | undefined {
  return (window as unknown as { __zalaUpdateStatus?: StatusHook }).__zalaUpdateStatus
}

function updateStatus(raw: unknown): void {
  act(() => { statusHook()!(raw) })
}

function renderPanel(extra: { open?: boolean; onClose?: () => void; actionRef?: { current: (() => void) | null } } = {}) {
  const onClose = extra.onClose ?? vi.fn()
  const actionRef = extra.actionRef ?? { current: null }
  const props = { open: extra.open ?? true, onClose, actionRef: actionRef as never }
  const utils = render(createElement(UpdatePanel, props))
  const rerender = (next: Partial<typeof props>) => utils.rerender(createElement(UpdatePanel, { ...props, ...next }))
  return { ...utils, onClose, actionRef, rerender }
}

describe('UpdatePanel — окно обновления APK', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'ru' })
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    delete (window as unknown as { __zalaUpdateStatus?: unknown }).__zalaUpdateStatus
  })

  afterEach(() => {
    cleanup()
    delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
    delete (window as unknown as { __zalaUpdateStatus?: unknown }).__zalaUpdateStatus
  })

  it('закрытое окно ничего не рисует', () => {
    expect(renderToStaticMarkup(createElement(UpdatePanel, { open: false, onClose() {} }))).toBe('')
  })

  it('показывает заголовок и подсказку закрытия', () => {
    const html = renderToStaticMarkup(createElement(UpdatePanel, { open: true, onClose() {} }))
    expect(html).toContain('Обновление приложения')
    expect(html).toContain('OK или «назад» — закрыть')
    expect(html).toContain('role="dialog"')
  })

  it('без нативного моста сообщает, что обновление доступно только в приложении', () => {
    const { actionRef } = renderPanel()
    expect(screen.getByText('Обновление APK доступно в Android TV приложении ZALA Web TV.')).toBeTruthy()
    expect(actionRef.current).toBeNull()
    expect(statusHook()).toBeUndefined()
  })

  it('мост без методов обновления считается отсутствующим', () => {
    installBridge({ setPairingCode() {}, clearPairingCode() {}, isPaired() {}, reportState() {}, reportCatalog() {} })
    renderPanel()
    expect(screen.getByText(/Обновление APK доступно/)).toBeTruthy()
    expect(statusHook()).toBeUndefined()
  })

  it('проверяет обновление, показывает установленную версию и статус проверки', () => {
    const bridge = makeBridge()
    installBridge(bridge)
    renderPanel()
    expect(bridge.getVersionInfo).toHaveBeenCalled()
    expect(bridge.checkUpdate).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Установлена версия: 1.2.3')).toBeTruthy()
    expect(screen.getByText('Проверяю обновления…')).toBeTruthy()
    expect(typeof statusHook()).toBe('function')
  })

  it('если версия без имени, показывает versionCode; без версии строку не рисует', () => {
    installBridge(makeBridge({ getVersionInfo: vi.fn(() => JSON.stringify({ versionCode: 7 })) }))
    renderPanel()
    expect(screen.getByText('Установлена версия: 7')).toBeTruthy()
    cleanup()

    installBridge(makeBridge({ getVersionInfo: vi.fn(() => 'not-json') }))
    const second = renderPanel()
    expect(second.container.textContent).not.toContain('Установлена версия')
  })

  it('отражает все состояния обновления', () => {
    installBridge(makeBridge())
    renderPanel()

    updateStatus({ state: 'latest' })
    expect(screen.getByText('Установлена последняя версия')).toBeTruthy()

    updateStatus({
      state: 'available',
      latest: { versionCode: 6, versionName: '2.0.0' },
      downloadUrl: 'https://example.test/app.apk',
    })
    expect(screen.getByText('Доступно обновление: 2.0.0')).toBeTruthy()
    expect(screen.getByText('OK — установить')).toBeTruthy()

    updateStatus({ state: 'downloading', progress: 42 })
    expect(screen.getByText('Загрузка обновления… 42%')).toBeTruthy()

    updateStatus({ state: 'downloading' })
    expect(screen.getByText('Загрузка обновления…')).toBeTruthy()

    updateStatus({ state: 'installing' })
    expect(screen.getByText('Открываю установщик…')).toBeTruthy()

    updateStatus({ state: 'permission' })
    expect(screen.getByText(/Разрешите установку приложений/)).toBeTruthy()

    updateStatus({ state: 'error', error: 'Сеть недоступна' })
    expect(screen.getByText('Сеть недоступна')).toBeTruthy()

    updateStatus({ state: 'error' })
    expect(screen.getByText('Не удалось проверить обновления')).toBeTruthy()
  })

  it('принимает статус JSON-строкой и обновляет текущую версию из статуса', () => {
    installBridge(makeBridge())
    renderPanel()
    updateStatus(JSON.stringify({ state: 'latest', current: { versionCode: 9, versionName: '3.1.0' } }))
    expect(screen.getByText('Установлена версия: 3.1.0')).toBeTruthy()
    expect(screen.getByText('Установлена последняя версия')).toBeTruthy()
  })

  it('некорректный статус игнорируется', () => {
    installBridge(makeBridge())
    renderPanel()
    updateStatus({ state: 'latest' })
    updateStatus({ state: 'unknown' })
    updateStatus('broken json')
    updateStatus(null)
    expect(screen.getByText('Установлена последняя версия')).toBeTruthy()
  })

  it('доступное обновление по OK запускает установку и сбрасывает действие', () => {
    const bridge = makeBridge()
    installBridge(bridge)
    const { actionRef } = renderPanel()
    updateStatus({
      state: 'available',
      latest: { versionCode: 6, versionName: '2.0.0' },
      downloadUrl: 'https://example.test/app.apk',
    })
    expect(actionRef.current).toBeTypeOf('function')

    act(() => { actionRef.current!() })
    expect(bridge.installUpdate).toHaveBeenCalledWith('https://example.test/app.apk')
    expect(screen.getByText('Загрузка обновления… 0%')).toBeTruthy()
    expect(actionRef.current).toBeNull()
  })

  it('без downloadUrl действие не назначается', () => {
    installBridge(makeBridge())
    const { actionRef } = renderPanel()
    updateStatus({ state: 'available', latest: { versionCode: 6, versionName: '2.0.0' } })
    expect(screen.getByText('Доступно обновление: 2.0.0')).toBeTruthy()
    expect(actionRef.current).toBeNull()
  })

  it('ошибка installUpdate и checkUpdate показывается текстом ошибки', () => {
    const bridge = makeBridge({ installUpdate: vi.fn(() => { throw new Error('boom') }) })
    installBridge(bridge)
    const { actionRef } = renderPanel()
    updateStatus({ state: 'available', downloadUrl: 'https://example.test/a.apk' })
    act(() => { actionRef.current!() })
    expect(screen.getByText('Не удалось проверить обновления')).toBeTruthy()

    cleanup()
    installBridge(makeBridge({ checkUpdate: vi.fn(() => { throw new Error('boom') }) }))
    const second = renderPanel()
    expect(screen.getByText('Не удалось проверить обновления')).toBeTruthy()
    expect(second.actionRef.current).toBeNull()
  })

  it('кнопка закрытия вызывает onClose', () => {
    installBridge(makeBridge())
    const onClose = vi.fn()
    renderPanel({ onClose })
    fireEvent.click(screen.getByText('OK или «назад» — закрыть'))
    expect(onClose).toHaveBeenCalled()
  })

  it('повторное открытие заново проверяет обновление и сбрасывает статус', () => {
    const bridge = makeBridge()
    installBridge(bridge)
    const { rerender, actionRef } = renderPanel()
    updateStatus({ state: 'available', downloadUrl: 'https://example.test/a.apk' })
    expect(actionRef.current).toBeTypeOf('function')

    rerender({ open: false })
    expect(statusHook()).toBeUndefined()
    expect(actionRef.current).toBeNull()

    rerender({ open: true })
    expect(bridge.checkUpdate).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Проверяю обновления…')).toBeTruthy()
    expect(actionRef.current).toBeNull()
    expect(typeof statusHook()).toBe('function')
  })

  it('при закрытии снимает только свой обработчик статуса', () => {
    installBridge(makeBridge())
    const { unmount } = renderPanel()
    const own = statusHook()
    expect(own).toBeTypeOf('function')
    unmount()
    expect(statusHook()).toBeUndefined()

    // чужой обработчик, установленный поверх, не удаляется
    installBridge(makeBridge())
    const second = renderPanel()
    const foreign: StatusHook = () => {}
    ;(window as unknown as { __zalaUpdateStatus?: StatusHook }).__zalaUpdateStatus = foreign
    second.unmount()
    expect(statusHook()).toBe(foreign)
  })

  it('без actionRef использует внутренний ref', () => {
    const bridge = makeBridge()
    installBridge(bridge)
    const onClose = vi.fn()
    render(createElement(UpdatePanel, { open: true, onClose }))
    updateStatus({ state: 'available', downloadUrl: 'https://example.test/a.apk' })
    expect(screen.getByText('OK — установить')).toBeTruthy()
  })
})
