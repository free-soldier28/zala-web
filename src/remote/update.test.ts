import { afterEach, describe, expect, it } from 'vitest'
import { isUpdateAvailable, normalizeUpdateStatus, parseVersionInfo } from './update'
import { getNativeUpdater } from './native'

const w = window as unknown as { ZalaNative?: unknown }

describe('update — проверка и разбор статуса обновления APK', () => {
  afterEach(() => { delete w.ZalaNative })

  it('parseVersionInfo читает JSON/объект и отбраковывает мусор', () => {
    expect(parseVersionInfo('{"versionCode": 12, "versionName": "1.0.12"}')).toEqual({ versionCode: 12, versionName: '1.0.12' })
    expect(parseVersionInfo({ versionCode: 5, versionName: '1.0.5' })).toEqual({ versionCode: 5, versionName: '1.0.5' })
    expect(parseVersionInfo('not json')).toBeNull()
    expect(parseVersionInfo({})).toBeNull()
    expect(parseVersionInfo(null)).toBeNull()
  })

  it('isUpdateAvailable сравнивает versionCode', () => {
    expect(isUpdateAvailable(5, 6)).toBe(true)
    expect(isUpdateAvailable(6, 6)).toBe(false)
    expect(isUpdateAvailable(7, 6)).toBe(false)
    expect(isUpdateAvailable(undefined as unknown as number, 6)).toBe(false)
  })

  it('normalizeUpdateStatus разбирает все состояния и ограничивает прогресс', () => {
    expect(normalizeUpdateStatus({ state: 'checking' })).toEqual({ state: 'checking' })
    expect(normalizeUpdateStatus('{"state":"latest","current":{"versionCode":5,"versionName":"1.0.5"}}')).toEqual({
      state: 'latest',
      current: { versionCode: 5, versionName: '1.0.5' },
    })
    const available = normalizeUpdateStatus({
      state: 'available',
      current: { versionCode: 5, versionName: '1.0.5' },
      latest: { versionCode: 6, versionName: '1.0.6', commit: 'abc', builtAt: '2026-12-22T00:00:00Z' },
      downloadUrl: 'https://github.com/x.apk',
    })
    expect(available?.state).toBe('available')
    expect(available?.latest).toEqual({
      versionCode: 6, versionName: '1.0.6', commit: 'abc', builtAt: '2026-12-22T00:00:00Z',
    })
    expect(available?.downloadUrl).toBe('https://github.com/x.apk')
    expect(normalizeUpdateStatus({ state: 'downloading', progress: 150 })?.progress).toBe(100)
    expect(normalizeUpdateStatus({ state: 'downloading', progress: -5 })?.progress).toBe(0)
    expect(normalizeUpdateStatus({ state: 'error', error: 'boom' })).toEqual({ state: 'error', error: 'boom' })
    expect(normalizeUpdateStatus({ state: 'weird' })).toBeNull()
    expect(normalizeUpdateStatus('{bad')).toBeNull()
  })

  it('getNativeUpdater требует методы обновления в мосте', () => {
    expect(getNativeUpdater()).toBeNull()
    w.ZalaNative = {
      setPairingCode() {}, clearPairingCode() {}, isPaired: () => false,
      reportState() {}, reportCatalog() {},
    }
    expect(getNativeUpdater()).toBeNull()
    const bridge = {
      setPairingCode() {}, clearPairingCode() {}, isPaired: () => false,
      reportState() {}, reportCatalog() {},
      getVersionInfo: () => '{}', checkUpdate() {}, installUpdate() {},
    }
    w.ZalaNative = bridge
    expect(getNativeUpdater()).toBe(bridge)
  })
})
