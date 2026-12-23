import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindNativeCommandHandler, canExitNativeApp, exitNativeApp, generatePairingCode, getNativeBridge, isNativeHost } from './native'

const w = window as unknown as { ZalaNative?: unknown; __zalaRemoteCommand?: (cmd: unknown) => void }

describe('native — JS-мост Android TV обёртки', () => {
  beforeEach(() => {
    delete w.ZalaNative
    delete w.__zalaRemoteCommand
  })

  it('generatePairingCode даёт 6 цифр в диапазоне 100000…999999', () => {
    expect(generatePairingCode(() => 0)).toBe('100000')
    expect(generatePairingCode(() => 0.5)).toBe('550000')
    expect(generatePairingCode(() => 0.999999)).toBe('999999')
    expect(generatePairingCode(() => -1)).toBe('100000')
    expect(generatePairingCode(() => 5)).toBe('999999')
    for (let i = 0; i < 20; i++) {
      expect(generatePairingCode()).toMatch(/^\d{6}$/)
      expect(Number(generatePairingCode())).toBeGreaterThanOrEqual(100000)
    }
  })

  it('getNativeBridge возвращает null без моста и с неполным мостом', () => {
    expect(getNativeBridge()).toBeNull()
    w.ZalaNative = { setPairingCode() {} }
    expect(getNativeBridge()).toBeNull()
    const bridge = {
      setPairingCode: vi.fn(),
      clearPairingCode: vi.fn(),
      isPaired: () => true,
      reportState: vi.fn(),
      reportCatalog: vi.fn(),
    }
    w.ZalaNative = bridge
    expect(getNativeBridge()).toBe(bridge)
  })

  it('isNativeHost определяет наличие ZalaNative', () => {
    expect(isNativeHost()).toBe(false)
    w.ZalaNative = {}
    expect(isNativeHost()).toBe(true)
  })

  it('canExitNativeApp / exitNativeApp вызывают exitApp из моста', () => {
    expect(canExitNativeApp()).toBe(false)
    expect(exitNativeApp()).toBe(false)

    w.ZalaNative = { exitApp: 'not-a-function' }
    expect(canExitNativeApp()).toBe(false)

    const exitApp = vi.fn()
    w.ZalaNative = { exitApp }
    expect(canExitNativeApp()).toBe(true)
    expect(exitNativeApp()).toBe(true)
    expect(exitApp).toHaveBeenCalledTimes(1)
  })

  it('bindNativeCommandHandler регистрирует и снимает обработчик', () => {
    const handler = vi.fn()
    const unbind = bindNativeCommandHandler(handler)
    expect(w.__zalaRemoteCommand).toBe(handler)
    w.__zalaRemoteCommand?.({ action: 'play' })
    expect(handler).toHaveBeenCalledWith({ action: 'play' })

    // чужой обработчик не затираем при снятии
    const other = vi.fn()
    w.__zalaRemoteCommand = other
    unbind()
    expect(w.__zalaRemoteCommand).toBe(other)
    bindNativeCommandHandler(handler)()
    expect(w.__zalaRemoteCommand).toBeUndefined()
  })
})
