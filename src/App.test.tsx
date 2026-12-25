// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const state = vi.hoisted(() => ({ tvEnabled: false }))

vi.mock('./pages/PlayerPage', () => ({
  PlayerPage: () => <div>player-page</div>,
}))

vi.mock('./pages/EpgPage', () => ({
  EpgPage: () => <div>epg-page</div>,
}))

vi.mock('./tv/TvProbe', () => ({
  TvProbe: ({ navigate }: { navigate: (r: 'player' | 'epg' | 'tv-probe') => void }) => (
    <div>
      tv-probe-page
      <button type="button" onClick={() => navigate('epg')}>probe-go-epg</button>
    </div>
  ),
}))

vi.mock('./tv/TvPlayer', () => ({
  TvPlayer: () => <div>tv-player</div>,
}))

vi.mock('./tv/TvEpgPage', () => ({
  TvEpgPage: () => <div>tv-epg</div>,
}))

vi.mock('./tv/mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./tv/mode')>()
  return {
    ...actual,
    useTvEnabled: () => state.tvEnabled,
  }
})

import App from './App'
import { useChannels } from './store/channels'
import { usePlayer } from './store/player'
import { useTheme } from './store/theme'
import { useLang } from './i18n'
import type { Channel } from './api/types'

const originalSetChannel = usePlayer.getState().setChannel

function setHash(hash: string) {
  window.history.replaceState(null, '', `/${hash}`)
}

function fireHashChange(hash: string) {
  act(() => {
    setHash(hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

function channel(id: string, number: number, extra: Partial<Channel> = {}): Channel {
  return {
    id, number, name: `Канал ${number}`, category: 'Общие', genre: 'Общие',
    hd: false, colorSeed: id, streamUrl: `https://example.test/${id}.m3u8`, source: 'real', ...extra,
  }
}

type RemoteWindow = Window & { __zalaRemoteCommand?: (cmd: unknown) => void }

beforeEach(() => {
  localStorage.clear()
  state.tvEnabled = false
  setHash('')
  useTheme.getState().setDark(true)
  useChannels.setState({ actualSource: null, channels: [] })
  usePlayer.setState({ currentChannelId: null, timeshiftStart: null, setChannel: originalSetChannel })
  useLang.getState().setLang('ru')
  delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
})

afterEach(() => {
  cleanup()
  state.tvEnabled = false
  useLang.getState().setLang('ru')
  delete (window as unknown as { ZalaNative?: unknown }).ZalaNative
})

describe('App — маршрутизация', () => {
  it('по умолчанию в обычном режиме показывает PlayerPage внутри MainLayout', () => {
    render(<App />)

    expect(screen.getByText('player-page')).not.toBeNull()
    expect(screen.queryByText('epg-page')).toBeNull()
    expect(screen.queryByText('tv-player')).toBeNull()
    // шапка MainLayout
    expect(screen.getByRole('button', { name: 'Язык: Русский' })).not.toBeNull()
  })

  it('#/epg показывает EpgPage внутри MainLayout', () => {
    setHash('#/epg')
    render(<App />)

    expect(screen.getByText('epg-page')).not.toBeNull()
    expect(screen.queryByText('player-page')).toBeNull()
    expect(screen.getByRole('button', { name: 'Язык: Русский' })).not.toBeNull()
  })

  it('#/tv-probe показывает TvProbe независимо от телевизионного режима', () => {
    state.tvEnabled = true
    setHash('#/tv-probe')
    render(<App />)

    expect(screen.getByText(/tv-probe-page/)).not.toBeNull()
    expect(screen.queryByText('tv-player')).toBeNull()
    // TvProbe рендерится без MainLayout
    expect(screen.queryByRole('button', { name: 'Язык: Русский' })).toBeNull()
  })

  it('в телевизионном режиме выбирает TvPlayer или TvEpgPage', () => {
    state.tvEnabled = true
    setHash('#/player')
    const { rerender } = render(<App />)
    expect(screen.getByText('tv-player')).not.toBeNull()
    expect(screen.queryByText('player-page')).toBeNull()

    fireHashChange('#/epg')
    expect(screen.getByText('tv-epg')).not.toBeNull()
    expect(screen.queryByText('tv-player')).toBeNull()

    fireHashChange('#/player')
    rerender(<App />)
    expect(screen.getByText('tv-player')).not.toBeNull()
  })

  it('реагирует на hashchange в обычном режиме', () => {
    render(<App />)
    expect(screen.getByText('player-page')).not.toBeNull()

    fireHashChange('#/epg')
    expect(screen.getByText('epg-page')).not.toBeNull()

    fireHashChange('#/tv-probe')
    expect(screen.getByText(/tv-probe-page/)).not.toBeNull()

    fireHashChange('#/player')
    expect(screen.getByText('player-page')).not.toBeNull()
  })

  it('передаёт navigate в TvProbe', () => {
    setHash('#/tv-probe')
    render(<App />)

    fireEvent.click(screen.getByText('probe-go-epg'))
    expect(window.location.hash).toBe('#/epg')

    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByText('epg-page')).not.toBeNull()
  })

  it('переключается между обычным и телевизионным интерфейсом при смене режима', () => {
    const { rerender } = render(<App />)
    expect(screen.getByText('player-page')).not.toBeNull()

    state.tvEnabled = true
    rerender(<App />)
    expect(screen.getByText('tv-player')).not.toBeNull()
    expect(screen.queryByText('player-page')).toBeNull()

    state.tvEnabled = false
    rerender(<App />)
    expect(screen.getByText('player-page')).not.toBeNull()
  })
})

describe('App — удалённое управление в телевизионном режиме', () => {
  function installNativeBridge() {
    const bridge = {
      setPairingCode: vi.fn(),
      clearPairingCode: vi.fn(),
      isPaired: vi.fn(() => false),
      reportState: vi.fn(),
      reportCatalog: vi.fn(),
    }
    ;(window as unknown as { ZalaNative?: unknown }).ZalaNative = bridge
    return bridge
  }

  it('на маршруте #/epg остаётся подключённым: команда channel_next включает канал и возвращает к плееру', () => {
    installNativeBridge()
    useChannels.setState({
      actualSource: 'real',
      channels: [channel('ch1', 1), channel('ch2', 2), channel('chAdult', 99, { adult: true })],
    })
    const setChannel = vi.fn()
    usePlayer.setState({ currentChannelId: 'ch1', setChannel })
    state.tvEnabled = true
    setHash('#/epg')
    render(<App />)
    expect(screen.getByText('tv-epg')).not.toBeNull()

    // раньше хук жил в TvPlayer и на странице программы размонтировался
    const command = (window as RemoteWindow).__zalaRemoteCommand
    expect(command).toBeTypeOf('function')

    act(() => command?.({ action: 'channel_next' }))
    expect(setChannel).toHaveBeenCalledWith('ch2', null, true)
    expect(window.location.hash).toBe('#/player')

    // подключение пережило смену маршрута: это тот же обработчик
    fireHashChange('#/player')
    expect(screen.getByText('tv-player')).not.toBeNull()
    expect((window as RemoteWindow).__zalaRemoteCommand).toBe(command)

    // «назад» без плеера на экране — возврат к просмотру
    fireHashChange('#/epg')
    expect(screen.getByText('tv-epg')).not.toBeNull()
    act(() => command?.({ action: 'back' }))
    expect(window.location.hash).toBe('#/player')
  })

  it('отдаёт каталог каналов, когда они приходят уже после подключения', () => {
    const bridge = installNativeBridge()
    state.tvEnabled = true
    setHash('#/epg')
    render(<App />)
    // на момент подключения каналы ещё не загружены
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(1)
    expect(JSON.parse(bridge.reportCatalog.mock.calls[0][0])).toEqual({ channels: [] })

    act(() => {
      useChannels.setState({
        channels: [channel('ch1', 1), channel('ch2', 2), channel('chAdult', 99, { adult: true })],
      })
    })
    expect(bridge.reportCatalog).toHaveBeenCalledTimes(2)
    expect(JSON.parse(bridge.reportCatalog.mock.calls[1][0])).toEqual({
      channels: [expect.objectContaining({ id: 'ch1' }), expect.objectContaining({ id: 'ch2' })],
    })
  })

  it('в обычном режиме удалённое управление не подключается', () => {
    installNativeBridge()
    render(<App />)
    expect((window as RemoteWindow).__zalaRemoteCommand).toBeUndefined()
  })
})
