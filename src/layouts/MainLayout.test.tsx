// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MainLayout, useHashRoute, type Route } from './MainLayout'
import { useTheme } from '../store/theme'
import { useChannels } from '../store/channels'
import { useLang } from '../i18n'
import { useTvMode } from '../tv/mode'

function RouteProbe() {
  const [route, navigate] = useHashRoute()
  return (
    <div>
      <span data-testid="route">{route}</span>
      <button type="button" onClick={() => navigate('player')}>go-player</button>
      <button type="button" onClick={() => navigate('epg')}>go-epg</button>
      <button type="button" onClick={() => navigate('tv-probe')}>go-probe</button>
    </div>
  )
}

function setHash(hash: string) {
  window.history.replaceState(null, '', `/${hash}`)
}

beforeEach(() => {
  localStorage.clear()
  useTheme.getState().setDark(true)
  useTvMode.getState().setMode('auto')
  useChannels.setState({ actualSource: null })
  useLang.getState().setLang('ru')
  setHash('')
})

afterEach(() => {
  cleanup()
  useChannels.setState({ actualSource: null })
  useLang.getState().setLang('ru')
  vi.restoreAllMocks()
})

describe('useHashRoute', () => {
  it('по умолчанию открывает player', () => {
    render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('player')
  })

  it('разбирает #/epg и #/tv-probe', () => {
    setHash('#/epg')
    const first = render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('epg')
    first.unmount()

    setHash('#/tv-probe')
    const second = render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('tv-probe')
    second.unmount()

    // префиксное совпадение тоже работает
    setHash('#/tv-probe?x=1')
    render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('tv-probe')
  })

  it('неизвестный маршрут считается player', () => {
    setHash('#/unknown')
    render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('player')
  })

  it('реагирует на hashchange', () => {
    render(<RouteProbe />)
    expect(screen.getByTestId('route').textContent).toBe('player')

    act(() => {
      setHash('#/epg')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByTestId('route').textContent).toBe('epg')

    act(() => {
      setHash('#/tv-probe')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByTestId('route').textContent).toBe('tv-probe')

    act(() => {
      setHash('#/player')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByTestId('route').textContent).toBe('player')
  })

  it('navigate меняет hash и маршрут', () => {
    render(<RouteProbe />)

    fireEvent.click(screen.getByText('go-epg'))
    expect(window.location.hash).toBe('#/epg')
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByTestId('route').textContent).toBe('epg')

    fireEvent.click(screen.getByText('go-probe'))
    expect(window.location.hash).toBe('#/tv-probe')

    fireEvent.click(screen.getByText('go-player'))
    expect(window.location.hash).toBe('#/player')
  })

  it('снимает обработчик hashchange при размонтировании', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<RouteProbe />)
    unmount()

    expect(removeSpy.mock.calls.map((c) => c[0])).toContain('hashchange')
  })
})

describe('MainLayout', () => {
  const navigate = vi.fn<(r: Route) => void>()

  beforeEach(() => {
    navigate.mockReset()
  })

  it('рендерит дочерний контент и шапку', () => {
    render(
      <MainLayout route="player" navigate={navigate}>
        <div>контент плеера</div>
      </MainLayout>,
    )

    expect(screen.getByText('контент плеера')).not.toBeNull()
    expect(screen.getByText('Z')).not.toBeNull()
    expect(screen.getByText('ala')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Язык: Русский' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Интерфейс для телевизора' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Переключить тему' })).not.toBeNull()
  })

  it('клик по логотипу и вкладкам вызывает navigate', () => {
    render(
      <MainLayout route="player" navigate={navigate}>
        <div />
      </MainLayout>,
    )

    fireEvent.click(screen.getByText('Z'))
    expect(navigate).toHaveBeenLastCalledWith('player')

    fireEvent.click(screen.getByText('Телевидение'))
    expect(navigate).toHaveBeenLastCalledWith('player')

    fireEvent.click(screen.getByText('ТВ'))
    expect(navigate).toHaveBeenLastCalledWith('player')

    fireEvent.click(screen.getAllByText('Программа')[0])
    expect(navigate).toHaveBeenLastCalledWith('epg')
  })

  it('подсвечивает активную вкладку', () => {
    const { rerender } = render(
      <MainLayout route="player" navigate={navigate}>
        <div />
      </MainLayout>,
    )
    const tvBtn = () => screen.getByText('Телевидение').closest('button')!
    const epgBtn = () => screen.getAllByText('Программа')[0].closest('button')!

    expect(tvBtn().className).toContain('bg-surface-2')
    expect(epgBtn().className).not.toContain('bg-surface-2')

    rerender(
      <MainLayout route="epg" navigate={navigate}>
        <div />
      </MainLayout>,
    )
    expect(tvBtn().className).not.toContain('bg-surface-2')
    expect(epgBtn().className).toContain('bg-surface-2')
  })

  it('показывает demo без реальных каналов и live с реальными', () => {
    render(
      <MainLayout route="player" navigate={navigate}>
        <div />
      </MainLayout>,
    )
    expect(screen.getByText('demo')).not.toBeNull()
    expect(screen.queryByText('live')).toBeNull()

    act(() => {
      useChannels.setState({ actualSource: 'real' })
    })
    expect(screen.getByText('live')).not.toBeNull()
    expect(screen.queryByText('demo')).toBeNull()

    act(() => {
      useChannels.setState({ actualSource: 'mock' })
    })
    expect(screen.getByText('demo')).not.toBeNull()
  })

  it('переключает тему и запоминает выбор', () => {
    render(
      <MainLayout route="player" navigate={navigate}>
        <div />
      </MainLayout>,
    )
    const themeBtn = () => screen.getByRole('button', { name: 'Переключить тему' })
    expect(useTheme.getState().dark).toBe(true)

    fireEvent.click(themeBtn())
    expect(useTheme.getState().dark).toBe(false)
    expect(localStorage.getItem('zala-web.theme')).toBe('light')

    fireEvent.click(themeBtn())
    expect(useTheme.getState().dark).toBe(true)
    expect(localStorage.getItem('zala-web.theme')).toBe('dark')
  })

  it('переключает телевизионный интерфейс', () => {
    render(
      <MainLayout route="player" navigate={navigate}>
        <div />
      </MainLayout>,
    )
    const tvBtn = screen.getByRole('button', { name: 'Интерфейс для телевизора' })
    expect(useTvMode.getState().mode).toBe('auto')

    fireEvent.click(tvBtn)
    expect(useTvMode.getState().mode).toBe('tv')

    fireEvent.click(tvBtn)
    expect(useTvMode.getState().mode).toBe('desktop')
  })
})
