import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlayerApi } from '../components/player/VideoPlayer'
import {
  attachRemoteScreen,
  deferRemoteCommand,
  flushDeferredRemoteCommands,
  remoteScreen,
  setRemoteCommandFlusher,
} from './tvScreen'

function makeApi(): PlayerApi {
  return {
    playing: true, muted: false, volume: 0.8, needUnmute: false, status: 'ready',
    live: true, lagSec: 0, archiveOn: false, archiveAvailable: true, archiveDepth: 3600,
    progPos: 0, progLen: 0,
    togglePlay: vi.fn(), setMute: vi.fn(), setVolume: vi.fn(), unmute: vi.fn(),
    stepArchive: vi.fn(), seekTo: vi.fn(), goLive: vi.fn(), toggleFullscreen: vi.fn(),
  }
}

function makeScreen(api: PlayerApi | null = makeApi()) {
  return {
    selectChannel: vi.fn(),
    stepChannel: vi.fn(),
    getApi: vi.fn(() => api),
    back: vi.fn(),
  }
}

let detach: (() => void) | null = null

afterEach(() => {
  detach?.()
  detach = null
  setRemoteCommandFlusher(null)
  flushDeferredRemoteCommands()
})

describe('tvScreen — экран плеера для удалённого управления', () => {
  it('экран доступен, пока зарегистрирован, и снимается с регистрации', () => {
    expect(remoteScreen()).toBeNull()
    const screen = makeScreen()
    detach = attachRemoteScreen(screen)
    expect(remoteScreen()).toBe(screen)
    detach()
    detach = null
    expect(remoteScreen()).toBeNull()
  })

  it('снятие старой регистрации не трогает новую', () => {
    const first = attachRemoteScreen(makeScreen())
    const second = makeScreen()
    detach = attachRemoteScreen(second)
    first()
    expect(remoteScreen()).toBe(second)
  })

  it('отложенные команды исполняются, когда появляется плеер с API', () => {
    const flusher = vi.fn()
    setRemoteCommandFlusher(flusher)
    expect(deferRemoteCommand({ action: 'pause' })).toBe(true)
    deferRemoteCommand({ action: 'volume_up' })
    // плеера нет — команды ждут
    expect(flusher).not.toHaveBeenCalled()

    detach = attachRemoteScreen(makeScreen())
    expect(flusher).toHaveBeenCalledTimes(1)
    expect(flusher).toHaveBeenCalledWith([{ action: 'pause' }, { action: 'volume_up' }])
    // очередь опустошена — повторно команды не исполняются
    flushDeferredRemoteCommands()
    expect(flusher).toHaveBeenCalledTimes(1)
  })

  it('команды ждут и плеер, и исполнителя', () => {
    deferRemoteCommand({ action: 'play' })
    // плеер появился раньше подключения — команда остаётся в очереди
    detach = attachRemoteScreen(makeScreen())
    expect(remoteScreen()).not.toBeNull()

    const flusher = vi.fn()
    setRemoteCommandFlusher(flusher)
    expect(flusher).toHaveBeenCalledTimes(1)
    expect(flusher).toHaveBeenCalledWith([{ action: 'play' }])
  })

  it('не исполняет команды, пока у экрана нет API плеера', () => {
    const flusher = vi.fn()
    setRemoteCommandFlusher(flusher)
    deferRemoteCommand({ action: 'pause' })
    detach = attachRemoteScreen(makeScreen(null))
    expect(flusher).not.toHaveBeenCalled()
    flushDeferredRemoteCommands()
    expect(flusher).not.toHaveBeenCalled()
  })

  it('очередь команд ограничена', () => {
    const flusher = vi.fn()
    setRemoteCommandFlusher(flusher)
    for (let i = 0; i < 25; i++) deferRemoteCommand({ action: 'volume_up', delta: i })
    detach = attachRemoteScreen(makeScreen())
    const commands = flusher.mock.calls[0][0] as Array<{ delta: number }>
    expect(commands).toHaveLength(20)
    // остаются самые свежие
    expect(commands[0].delta).toBe(5)
    expect(commands[19].delta).toBe(24)
  })
})
