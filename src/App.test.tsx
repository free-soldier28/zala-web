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
import { useTheme } from './store/theme'
import { useLang } from './i18n'

function setHash(hash: string) {
  window.history.replaceState(null, '', `/${hash}`)
}

function fireHashChange(hash: string) {
  act(() => {
    setHash(hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

beforeEach(() => {
  localStorage.clear()
  state.tvEnabled = false
  setHash('')
  useTheme.getState().setDark(true)
  useChannels.setState({ actualSource: null })
  useLang.getState().setLang('ru')
})

afterEach(() => {
  cleanup()
  state.tvEnabled = false
  useLang.getState().setLang('ru')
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
