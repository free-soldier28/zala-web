import { describe, expect, it, vi } from 'vitest'
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import type { Lang } from '../i18n'
import { executeRemoteCommand, findRemoteChannel, type RemoteTarget } from './commands'

function ch(partial: Partial<Channel> & Pick<Channel, 'id' | 'number' | 'name'>): Channel {
  return {
    category: 'Общие',
    genre: 'Общие',
    subjects: ['Общие'],
    hd: false,
    colorSeed: '000000',
    streamUrl: 'https://example.com/x.m3u8',
    source: 'real',
    ...partial,
  }
}

const channels: Channel[] = [
  ch({ id: 'p', number: 1, name: 'Первый', category: 'Общедоступный', subjects: ['Общедоступный', 'HD'], hd: true }),
  ch({ id: 'r1', number: 2, name: 'Россия 1', category: 'Общедоступный', subjects: ['Общедоступный'] }),
  ch({ id: 'match', number: 3, name: 'Матч!', category: 'Спорт', genre: 'Спорт', subjects: ['Спорт'] }),
  ch({ id: 'adult', number: 999, name: 'Секрет', adult: true }),
]

interface ApiState {
  playing: boolean
  muted: boolean
  volume: number
}

function makeApi(initial: Partial<ApiState> = {}) {
  const state: ApiState = { playing: false, muted: false, volume: 0.5, ...initial }
  const spies = {
    togglePlay: vi.fn(() => { state.playing = !state.playing }),
    setMute: vi.fn((muted: boolean) => { state.muted = muted }),
    setVolume: vi.fn((volume: number) => { state.volume = volume }),
    unmute: vi.fn(),
    stepArchive: vi.fn(),
    seekTo: vi.fn(),
    goLive: vi.fn(),
    toggleFullscreen: vi.fn(),
  }
  const api: PlayerApi = {
    get playing() { return state.playing },
    get muted() { return state.muted },
    get volume() { return state.volume },
    needUnmute: false,
    status: 'ready',
    live: true,
    lagSec: 0,
    archiveOn: false,
    archiveAvailable: true,
    archiveDepth: 48 * 3600,
    prog: { id: 'pr', channelId: 'p', title: 'Новости', genre: '', start: 1000, stop: 2000 },
    progPos: 10,
    progLen: 100,
    togglePlay: spies.togglePlay,
    setMute: spies.setMute,
    setVolume: spies.setVolume,
    unmute: spies.unmute,
    stepArchive: spies.stepArchive,
    seekTo: spies.seekTo,
    goLive: spies.goLive,
    toggleFullscreen: spies.toggleFullscreen,
  }
  return { api, spies, state }
}

function makeTarget(api: PlayerApi | null = makeApi().api) {
  let lang: Lang = 'ru'
  const favorites = new Set<string>()
  const selectChannel = vi.fn()
  const stepChannel = vi.fn()
  const setLanguage = vi.fn((next: Lang) => { lang = next })
  const addFavorite = vi.fn((id: string) => { favorites.add(id) })
  const removeFavorite = vi.fn((id: string) => { favorites.delete(id) })
  const target: RemoteTarget = {
    channels,
    current: channels[0],
    selectChannel,
    stepChannel,
    getApi: () => api,
    getLanguage: () => lang,
    setLanguage,
    isFavorite: (id: string) => favorites.has(id),
    addFavorite,
    removeFavorite,
  }
  return { target, api, favorites, mocks: { selectChannel, stepChannel, setLanguage, addFavorite, removeFavorite } }
}

describe('findRemoteChannel — поиск канала на клиенте', () => {
  it('находит по id, номеру, названию и жанру, игнорируя взрослые', () => {
    expect(findRemoteChannel(channels, { channelId: 'match' })?.id).toBe('match')
    expect(findRemoteChannel(channels, { number: 2 })?.id).toBe('r1')
    expect(findRemoteChannel(channels, { query: 'россия 1' })?.id).toBe('r1')
    expect(findRemoteChannel(channels, { query: 'спорт' })?.id).toBe('match')
    expect(findRemoteChannel(channels, { query: '3' })?.id).toBe('match')
    expect(findRemoteChannel(channels, { query: '  ' })).toBeUndefined()
    expect(findRemoteChannel(channels, { number: 999 })).toBeUndefined()
    expect(findRemoteChannel(channels, { query: 'секрет' })).toBeUndefined()
  })
})

describe('executeRemoteCommand — команды управления', () => {
  it('переключает канал по channelId, номеру и названию', () => {
    const { target, mocks } = makeTarget()
    expect(executeRemoteCommand({ action: 'channel', channelId: 'r1' }, target)).toEqual({ ok: true })
    expect(mocks.selectChannel).toHaveBeenCalledWith(channels[1])
    expect(executeRemoteCommand({ action: 'channel', number: 3 }, target)).toEqual({ ok: true })
    expect(mocks.selectChannel).toHaveBeenCalledWith(channels[2])
    expect(executeRemoteCommand({ action: 'channel', query: 'первый' }, target)).toEqual({ ok: true })
    expect(mocks.selectChannel).toHaveBeenCalledWith(channels[0])
    expect(executeRemoteCommand({ action: 'channel', query: 'нет такого' }, target)).toEqual({ ok: false, error: 'channel_not_found' })
  })

  it('листает следующий и предыдущий канал', () => {
    const { target, mocks } = makeTarget()
    expect(executeRemoteCommand({ action: 'channel_next' }, target)).toEqual({ ok: true })
    expect(executeRemoteCommand({ action: 'channel_prev' }, target)).toEqual({ ok: true })
    expect(mocks.stepChannel).toHaveBeenNthCalledWith(1, 1)
    expect(mocks.stepChannel).toHaveBeenNthCalledWith(2, -1)
  })

  it('управляет паузой/воспроизведением только при необходимости', () => {
    const { api, spies } = makeApi({ playing: false })
    const { target } = makeTarget(api)
    expect(executeRemoteCommand({ action: 'play' }, target)).toEqual({ ok: true })
    expect(spies.togglePlay).toHaveBeenCalledTimes(1)
    executeRemoteCommand({ action: 'play' }, target)
    expect(spies.togglePlay).toHaveBeenCalledTimes(1)
    executeRemoteCommand({ action: 'pause' }, target)
    expect(spies.togglePlay).toHaveBeenCalledTimes(2)
    executeRemoteCommand({ action: 'play_pause' }, target)
    expect(spies.togglePlay).toHaveBeenCalledTimes(3)
  })

  it('управляет звуком, громкостью и ограничивает диапазон', () => {
    const { api, spies } = makeApi({ muted: false, volume: 0.5 })
    const { target } = makeTarget(api)
    expect(executeRemoteCommand({ action: 'mute', muted: true }, target)).toEqual({ ok: true })
    expect(spies.setMute).toHaveBeenLastCalledWith(true)
    expect(executeRemoteCommand({ action: 'mute_toggle' }, target)).toEqual({ ok: true })
    expect(spies.setMute).toHaveBeenLastCalledWith(false)
    expect(executeRemoteCommand({ action: 'volume_up', delta: 0.1 }, target)).toEqual({ ok: true })
    expect(spies.setVolume).toHaveBeenLastCalledWith(0.6)
    expect(executeRemoteCommand({ action: 'volume_down', delta: 0.3 }, target)).toEqual({ ok: true })
    expect(spies.setVolume).toHaveBeenLastCalledWith(0.3)
    expect(executeRemoteCommand({ action: 'volume_set', volume: 1.5 }, target)).toEqual({ ok: true })
    expect(spies.setVolume).toHaveBeenLastCalledWith(1)
    expect(executeRemoteCommand({ action: 'volume_set', volume: 'bad' as unknown as number }, target)).toEqual({ ok: false, error: 'invalid_volume' })
  })

  it('перематывает архив, возвращает в эфир и запускает с начала', () => {
    const { api, spies } = makeApi()
    const { target } = makeTarget(api)
    expect(executeRemoteCommand({ action: 'step_archive', deltaSec: -300 }, target)).toEqual({ ok: true })
    expect(spies.stepArchive).toHaveBeenLastCalledWith(-300)
    expect(executeRemoteCommand({ action: 'archive_back', deltaSec: 120 }, target)).toEqual({ ok: true })
    expect(spies.stepArchive).toHaveBeenLastCalledWith(-120)
    expect(executeRemoteCommand({ action: 'archive_forward', deltaSec: 60 }, target)).toEqual({ ok: true })
    expect(spies.stepArchive).toHaveBeenLastCalledWith(60)
    expect(executeRemoteCommand({ action: 'live' }, target)).toEqual({ ok: true })
    expect(spies.goLive).toHaveBeenCalledTimes(1)
    expect(executeRemoteCommand({ action: 'programme_start' }, target)).toEqual({ ok: true })
    expect(spies.seekTo).toHaveBeenCalledWith(1000)
  })

  it('на канале без архива не трогает поток командами перемотки', () => {
    const { api, spies } = makeApi()
    api.archiveAvailable = false
    const { target } = makeTarget(api)
    for (const action of ['step_archive', 'archive_back', 'archive_forward', 'programme_start']) {
      expect(executeRemoteCommand({ action }, target)).toEqual({ ok: false, error: 'archive_unavailable' })
    }
    expect(spies.stepArchive).not.toHaveBeenCalled()
    expect(spies.seekTo).not.toHaveBeenCalled()
    // возврат в эфир остаётся доступным — он ничего не меняет в адресе потока
    expect(executeRemoteCommand({ action: 'live' }, target)).toEqual({ ok: true })
  })

  it('добавляет в избранное текущий или указанный канал', () => {
    const { target, mocks } = makeTarget()
    expect(executeRemoteCommand({ action: 'favorite_add' }, target)).toEqual({ ok: true })
    expect(mocks.addFavorite).toHaveBeenCalledWith('p')
    expect(executeRemoteCommand({ action: 'favorite_add', channelId: 'r1' }, target)).toEqual({ ok: true })
    expect(mocks.addFavorite).toHaveBeenLastCalledWith('r1')
    expect(executeRemoteCommand({ action: 'favorite_remove', query: 'россия 1' }, target)).toEqual({ ok: true })
    expect(mocks.removeFavorite).toHaveBeenCalledWith('r1')
    expect(executeRemoteCommand({ action: 'favorite_toggle', channelId: 'match' }, target)).toEqual({ ok: true })
    expect(mocks.addFavorite).toHaveBeenLastCalledWith('match')
    expect(executeRemoteCommand({ action: 'favorite_toggle', channelId: 'match' }, target)).toEqual({ ok: true })
    expect(mocks.removeFavorite).toHaveBeenLastCalledWith('match')
  })

  it('переключает язык по коду и по кругу', () => {
    const { target, mocks } = makeTarget()
    expect(executeRemoteCommand({ action: 'set_language', lang: 'en' }, target)).toEqual({ ok: true })
    expect(mocks.setLanguage).toHaveBeenLastCalledWith('en')
    expect(executeRemoteCommand({ action: 'language_next' }, target)).toEqual({ ok: true })
    expect(mocks.setLanguage).toHaveBeenLastCalledWith('be')
    expect(executeRemoteCommand({ action: 'language_next' }, target)).toEqual({ ok: true })
    expect(mocks.setLanguage).toHaveBeenLastCalledWith('ru')
    expect(executeRemoteCommand({ action: 'set_language', lang: 'fr' }, target)).toEqual({ ok: false, error: 'invalid_language' })
  })

  it('возвращает player_not_ready без API и unknown_action для неизвестной команды', () => {
    const { target } = makeTarget(null)
    expect(executeRemoteCommand({ action: 'play' }, target)).toEqual({ ok: false, error: 'player_not_ready' })
    expect(executeRemoteCommand({ action: 'teleport' }, target)).toEqual({ ok: false, error: 'unknown_action' })
  })

  it('без плеера отдаёт команду цели deferCommand, а прочие команды не трогает', () => {
    const { target } = makeTarget(null)
    const deferCommand = vi.fn(() => true)
    target.deferCommand = deferCommand
    expect(executeRemoteCommand({ action: 'pause' }, target)).toEqual({ ok: true })
    expect(deferCommand).toHaveBeenCalledWith({ action: 'pause' })
    expect(executeRemoteCommand({ action: 'volume_up', delta: 0.2 }, target)).toEqual({ ok: true })
    expect(deferCommand).toHaveBeenLastCalledWith({ action: 'volume_up', delta: 0.2 })

    // команды каналов и языка плеер не требуют
    expect(executeRemoteCommand({ action: 'channel_next' }, target)).toEqual({ ok: true })
    expect(executeRemoteCommand({ action: 'language_next' }, target)).toEqual({ ok: true })
    expect(deferCommand).toHaveBeenCalledTimes(2)
    // неизвестная команда остаётся неизвестной
    expect(executeRemoteCommand({ action: 'teleport' }, target)).toEqual({ ok: false, error: 'unknown_action' })
    expect(deferCommand).toHaveBeenCalledTimes(2)
  })

  it('если цель не принимает отложенную команду — player_not_ready; при плеере deferCommand не нужен', () => {
    const { target } = makeTarget(null)
    target.deferCommand = vi.fn(() => false)
    expect(executeRemoteCommand({ action: 'play' }, target)).toEqual({ ok: false, error: 'player_not_ready' })

    const ready = makeTarget()
    ready.target.deferCommand = vi.fn(() => true)
    expect(executeRemoteCommand({ action: 'play' }, ready.target)).toEqual({ ok: true })
    expect(ready.api?.togglePlay).toHaveBeenCalledTimes(1)
    expect(ready.target.deferCommand).not.toHaveBeenCalled()
  })

  it('«назад» отдаёт экрану; без экрана это неизвестная команда', () => {
    const { target } = makeTarget()
    expect(executeRemoteCommand({ action: 'back' }, target)).toEqual({ ok: false, error: 'unknown_action' })

    const back = vi.fn(() => true)
    target.back = back
    expect(executeRemoteCommand({ action: 'back' }, target)).toEqual({ ok: true })
    expect(back).toHaveBeenCalledTimes(1)
    target.back = vi.fn(() => false)
    expect(executeRemoteCommand({ action: 'back' }, target)).toEqual({ ok: false, error: 'unknown_action' })
  })
})
