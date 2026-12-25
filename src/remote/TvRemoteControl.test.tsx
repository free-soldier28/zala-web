// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import { useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { useFavorites } from '../store/favorites'
import { useLang } from '../i18n'
import { executeRemoteCommand, type RemoteCommand, type RemoteTarget } from './commands'
import { attachRemoteScreen } from './tvScreen'
import { TvRemoteControl } from './TvRemoteControl'

const remote = vi.hoisted(() => {
  const report = vi.fn()
  return { target: null as RemoteTarget | null, report, handle: { report } }
})

vi.mock('./useRemoteControl', () => ({
  useRemoteControl: (target: RemoteTarget) => {
    remote.target = target
    return remote.handle
  },
}))

function channel(id: string, number: number, extra: Partial<Channel> = {}): Channel {
  return {
    id, number, name: `Канал ${number}`, category: 'Общие', genre: 'Общие',
    hd: false, colorSeed: id, streamUrl: `https://example.test/${id}.m3u8`, ...extra,
  }
}

const channels = [channel('ch1', 1), channel('ch2', 2), channel('chAdult', 99, { adult: true })]

function makeApi(overrides: Partial<PlayerApi> = {}): PlayerApi {
  return {
    playing: true,
    muted: false,
    volume: 0.8,
    needUnmute: false,
    status: 'ready',
    live: true,
    lagSec: 0,
    archiveOn: false,
    archiveAvailable: true,
    archiveDepth: 3600,
    progPos: 0,
    progLen: 0,
    togglePlay: vi.fn(),
    setMute: vi.fn(),
    setVolume: vi.fn(),
    unmute: vi.fn(),
    stepArchive: vi.fn(),
    seekTo: vi.fn(),
    goLive: vi.fn(),
    toggleFullscreen: vi.fn(),
    ...overrides,
  }
}

type SetChannel = (id: string | null, startAt?: number | null, persist?: boolean) => void
let setChannel: Mock<SetChannel>
let detach: (() => void) | null = null

function mount(route: 'player' | 'epg' | 'tv-probe' = 'epg') {
  const navigate = vi.fn()
  render(<TvRemoteControl route={route} navigate={navigate} />)
  return navigate
}

function run(cmd: RemoteCommand) {
  return executeRemoteCommand(cmd, remote.target as RemoteTarget)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setChannel = vi.fn()
  useChannels.setState({ channels })
  usePlayer.setState({ currentChannelId: 'ch1', setChannel })
  useFavorites.setState({ ids: [] })
  useLang.getState().setLang('ru')
})

afterEach(() => {
  cleanup()
  detach?.()
  detach = null
})

describe('TvRemoteControl — управление на уровне App', () => {
  it('отдаёт подключению каталог без взрослых каналов и текущий канал', () => {
    mount('player')
    expect(remote.target?.channels.map((c) => c.id)).toEqual(['ch1', 'ch2'])
    expect(remote.target?.current?.id).toBe('ch1')
  })

  it('без плеера на экране включает следующий канал напрямую и возвращается к просмотру', () => {
    const navigate = mount('epg')
    expect(run({ action: 'channel_next' })).toEqual({ ok: true })
    expect(setChannel).toHaveBeenCalledWith('ch2', null, true)
    expect(navigate).toHaveBeenCalledWith('player')

    expect(run({ action: 'channel', channelId: 'ch1' })).toEqual({ ok: true })
    expect(setChannel).toHaveBeenLastCalledWith('ch1', null, true)
    // взрослые каналы голосом не включаются
    expect(run({ action: 'channel', channelId: 'chAdult' })).toEqual({ ok: false, error: 'channel_not_found' })
  })

  it('на странице плеера без зарегистрированного экрана никуда не уходит', () => {
    const navigate = mount('player')
    run({ action: 'channel_next' })
    expect(setChannel).toHaveBeenCalledWith('ch2', null, true)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('когда плеер на экране, команды уходят его обработчикам — тем же, что у пульта', () => {
    const navigate = mount('player')
    const api = makeApi()
    const screen = {
      selectChannel: vi.fn(),
      stepChannel: vi.fn(),
      getApi: () => api,
      back: vi.fn(),
    }
    detach = attachRemoteScreen(screen)

    run({ action: 'channel_next' })
    expect(screen.stepChannel).toHaveBeenCalledWith(1)
    run({ action: 'channel_prev' })
    expect(screen.stepChannel).toHaveBeenLastCalledWith(-1)
    expect(run({ action: 'channel', channelId: 'ch2' })).toEqual({ ok: true })
    expect(screen.selectChannel).toHaveBeenCalledWith(channels[1])
    expect(setChannel).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()

    expect(run({ action: 'pause' })).toEqual({ ok: true })
    expect(api.togglePlay).toHaveBeenCalledTimes(1)
    expect(run({ action: 'back' })).toEqual({ ok: true })
    expect(screen.back).toHaveBeenCalledTimes(1)
  })

  it('команды плеера без плеера ждут его появления и исполняются сразу после', () => {
    mount('epg')
    expect(run({ action: 'pause' })).toEqual({ ok: true })
    expect(run({ action: 'volume_up', delta: 0.1 })).toEqual({ ok: true })
    expect(run({ action: 'mute' })).toEqual({ ok: true })

    const api = makeApi()
    act(() => {
      detach = attachRemoteScreen({
        selectChannel: vi.fn(),
        stepChannel: vi.fn(),
        getApi: () => api,
        back: vi.fn(),
      })
    })
    expect(api.togglePlay).toHaveBeenCalledTimes(1)
    expect(api.setVolume).toHaveBeenCalledWith(0.9)
    expect(api.setMute).toHaveBeenCalledWith(true)
    // после исполнения состояние уходит серверу
    expect(remote.report).toHaveBeenCalled()
  })

  it('«назад» без плеера возвращает к просмотру, а на экране плеера без экрана нечего делать', () => {
    const navigate = mount('epg')
    expect(run({ action: 'back' })).toEqual({ ok: true })
    expect(navigate).toHaveBeenCalledWith('player')

    cleanup()
    const stay = mount('player')
    expect(run({ action: 'back' })).toEqual({ ok: false, error: 'unknown_action' })
    expect(stay).not.toHaveBeenCalled()

    cleanup()
    const fromProbe = mount('tv-probe')
    expect(run({ action: 'back' })).toEqual({ ok: true })
    expect(fromProbe).toHaveBeenCalledWith('player')
  })

  it('избранное и язык работают через сторы, как на экране плеера', () => {
    mount('epg')
    const target = remote.target as RemoteTarget
    expect(run({ action: 'favorite_add' })).toEqual({ ok: true })
    expect(useFavorites.getState().ids).toEqual(['ch1'])
    expect(target.isFavorite('ch1')).toBe(true)
    expect(run({ action: 'favorite_remove' })).toEqual({ ok: true })
    expect(useFavorites.getState().ids).toEqual([])

    expect(run({ action: 'set_language', lang: 'en' })).toEqual({ ok: true })
    expect(useLang.getState().lang).toBe('en')
    target.setLanguage('ru')
    expect(useLang.getState().lang).toBe('ru')
  })
})
