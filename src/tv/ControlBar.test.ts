// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ControlBar, fmtHms } from './ControlBar'
import { useFavorites } from '../store/favorites'
import { useLang } from '../i18n'
import type { PlayerApi } from '../components/player/VideoPlayer'
import type { Channel, Programme } from '../api'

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
    archiveDepth: 48 * 3600,
    prog: undefined,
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

const channel = { id: 'ch-1', name: 'Канал', number: 1, hd: true } as never

function renderStatic() {
  return renderToStaticMarkup(
    createElement(ControlBar, {
      api: makeApi(),
      apiRef: { current: null },
      channel,
      programmes: [],
      onOpenChannels() {},
      onOpenProgramme() {},
      onOpenMenu() {},
    }),
  )
}

function setup(apiOverrides: Partial<PlayerApi> = {}, programmes: Programme[] = [], extra: { channel?: Channel } = {}) {
  const api = makeApi(apiOverrides)
  const apiRef: { current: { handleKey(key: string): boolean } | null } = { current: null }
  const onOpenChannels = vi.fn()
  const onOpenProgramme = vi.fn()
  const onOpenMenu = vi.fn()
  const chan = extra.channel ?? channel
  const props = { api, apiRef: apiRef as never, channel: chan, programmes, onOpenChannels, onOpenProgramme, onOpenMenu }
  const utils = render(createElement(ControlBar, props))
  const rerender = (next: Partial<typeof props>) => utils.rerender(createElement(ControlBar, { ...props, ...next }))
  return { ...utils, api, apiRef, onOpenChannels, onOpenProgramme, onOpenMenu, props, rerender }
}

function press(apiRef: { current: { handleKey(key: string): boolean } | null }, key: string): boolean {
  let res = false
  act(() => { res = apiRef.current!.handleKey(key) })
  return res
}

function activeAction(container: HTMLElement): string | null {
  const active = [...container.querySelectorAll('button[data-action]')].find((b) => b.className.includes('bg-ink-1 text-surface'))
  return active?.getAttribute('data-action') ?? null
}

describe('ControlBar — ряд кнопок в одну строку со скрытым скроллом', () => {
  it('не переносит кнопки на вторую строку и скрывает полосу прокрутки', () => {
    const html = renderStatic()
    expect(html).not.toContain('flex-wrap')
    expect(html).toContain('overflow-x-auto')
    expect(html).toContain('scrollbar-width:none')
    expect(html).toContain('webkit-scrollbar')
  })

  it('все кнопки, включая «Меню», присутствуют в разметке', () => {
    const html = renderStatic()
    for (const id of ['fromStart', 'rewind60', 'play', 'forward60', 'goLive', 'mute', 'fav', 'channels', 'programme', 'menu']) {
      expect(html).toContain(`data-action="${id}"`)
    }
  })
})

describe('ControlBar — управление пультом и действиями', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'ru' })
    useFavorites.setState({ ids: [] })
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('←→ листают кнопки по кругу и пропускают заблокированные', () => {
    const { container, apiRef } = setup({ archiveOn: true, archiveAvailable: true })
    expect(activeAction(container)).toBe('fromStart')
    expect(press(apiRef, 'ArrowLeft')).toBe(true)
    expect(activeAction(container)).toBe('menu')
    expect(press(apiRef, 'ArrowRight')).toBe(true)
    expect(activeAction(container)).toBe('fromStart')
    cleanup()

    // выключаем архив: «С начала», ±60 и «В эфир» заблокированы
    const s = setup({ archiveOn: false, archiveAvailable: false })
    expect(activeAction(s.container)).toBe('play')
    const disabled = [...s.container.querySelectorAll('button[data-action]')]
      .filter((b) => (b as HTMLButtonElement).disabled)
      .map((b) => b.getAttribute('data-action'))
    expect(disabled).toEqual(['fromStart', 'rewind60', 'forward60', 'goLive'])

    press(s.apiRef, 'ArrowRight')
    expect(activeAction(s.container)).toBe('mute')
    press(s.apiRef, 'ArrowLeft')
    expect(activeAction(s.container)).toBe('play')
    press(s.apiRef, 'ArrowLeft')
    expect(activeAction(s.container)).toBe('menu')
  })

  it('при смене доступности архива курсор не остаётся на заблокированной кнопке', () => {
    const { container, apiRef, rerender } = setup({ archiveOn: true, archiveAvailable: true })
    press(apiRef, 'ArrowRight')
    press(apiRef, 'ArrowRight')
    press(apiRef, 'ArrowRight')
    press(apiRef, 'ArrowRight')
    expect(activeAction(container)).toBe('goLive')

    rerender({ api: makeApi({ archiveOn: false, archiveAvailable: true }) })
    expect(activeAction(container)).toBe('mute')

    // блокировка выбранной первой кнопки тоже уводит курсор
    const second = setup({ archiveOn: false, archiveAvailable: true })
    expect(activeAction(second.container)).toBe('fromStart')
    second.rerender({ api: makeApi({ archiveOn: false, archiveAvailable: false }) })
    expect(activeAction(second.container)).toBe('play')
  })

  it('Enter и пробел нажимают выбранную кнопку, неизвестная клавиша не обрабатывается', () => {
    const { api, apiRef } = setup()
    expect(press(apiRef, 'Escape')).toBe(false)
    // fromStart без передач ничего не делает
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(api.seekTo).not.toHaveBeenCalled()

    press(apiRef, 'ArrowRight') // rewind60
    press(apiRef, 'ArrowRight') // play
    expect(press(apiRef, 'Enter')).toBe(true)
    expect(api.togglePlay).toHaveBeenCalledTimes(1)
    expect(press(apiRef, ' ')).toBe(true)
    expect(api.togglePlay).toHaveBeenCalledTimes(2)
  })

  it('«С начала» перематывает к первой передаче в пределах архива', () => {
    const now = Date.now()
    const programmes: Programme[] = [
      { id: 'old', channelId: 'ch-1', title: 'Старая', genre: '', start: now - 50 * 3600_000, stop: now + 3600_000 },
      { id: 'ok', channelId: 'ch-1', title: 'Идёт', genre: '', start: now - 1800_000, stop: now + 1800_000 },
      { id: 'future', channelId: 'ch-1', title: 'Будущая', genre: '', start: now + 3600_000, stop: now + 7200_000 },
    ]
    const { api, apiRef } = setup({ archiveDepth: 48 * 3600 }, programmes)
    expect(apiRef.current!.handleKey('Enter')).toBe(true)
    expect(api.seekTo).toHaveBeenCalledWith(programmes[1].start)
  })

  it('клики по кнопкам вызывают действия плеера', () => {
    const { container, api, onOpenChannels, onOpenProgramme, onOpenMenu } = setup({
      muted: false,
      archiveAvailable: true,
      archiveOn: true,
    })
    const click = (id: string) => fireEvent.click(container.querySelector(`[data-action="${id}"]`)!)

    click('rewind60')
    expect(api.stepArchive).toHaveBeenCalledWith(-60)
    click('forward60')
    expect(api.stepArchive).toHaveBeenCalledWith(60)
    click('goLive')
    expect(api.goLive).toHaveBeenCalled()
    click('play')
    expect(api.togglePlay).toHaveBeenCalled()
    click('mute')
    expect(api.setMute).toHaveBeenCalledWith(true)
    click('channels')
    expect(onOpenChannels).toHaveBeenCalled()
    click('programme')
    expect(onOpenProgramme).toHaveBeenCalled()
    click('menu')
    expect(onOpenMenu).toHaveBeenCalled()
  })

  it('кнопка избранного переключает канал в хранилище и подсвечивается', () => {
    const { container } = setup()
    fireEvent.click(container.querySelector('[data-action="fav"]')!)
    expect(useFavorites.getState().ids).toContain('ch-1')

    const favButton = container.querySelector('[data-action="fav"]') as HTMLButtonElement
    expect(favButton.className).toContain('bg-surface-3')
    expect(favButton.querySelector('svg')!.getAttribute('class')).toContain('fill-current')

    fireEvent.click(favButton)
    expect(useFavorites.getState().ids).not.toContain('ch-1')
    expect(favButton.querySelector('svg')!.getAttribute('class')).toContain('fill-none')
  })

  it('иконки и подписи отражают состояние play/mute', () => {
    const paused = setup({ playing: false, muted: true })
    // при выключенном звуке клик включает его
    fireEvent.click(paused.container.querySelector('[data-action="mute"]')!)
    expect(paused.api.setMute).toHaveBeenCalledWith(false)
    expect(paused.container.querySelector('[data-action="play"]')!.innerHTML).toContain('M8 5v14l11-7z')

    paused.rerender({ api: makeApi({ playing: true, muted: false }) })
    expect(paused.container.querySelector('[data-action="play"]')!.innerHTML).toContain('M6 5h4v14H6z')
    expect(paused.container.querySelector('[data-action="mute"]')!.innerHTML).toContain('M3 9v6h4l5 4V5L7 9z')
  })

  it('показывает шкалу передачи и отставание от эфира', () => {
    const start = new Date(2026, 0, 1, 10, 0, 0).getTime()
    const stop = new Date(2026, 0, 1, 11, 0, 0).getTime()
    const prog: Programme = { id: 'p', channelId: 'ch-1', title: 'Фильм', genre: '', start, stop }
    const { container, rerender } = setup({
      archiveAvailable: true,
      archiveOn: true,
      lagSec: 3725,
      prog,
      progPos: 600,
      progLen: 3600,
    })
    expect(container.textContent).toContain('10:00')
    expect(container.textContent).toContain('11:00')
    expect(container.textContent).toContain('Фильм')
    expect(container.textContent).toContain('−1:02:05')
    expect(container.querySelector('.bg-ink-1\\/50')).toBeTruthy()

    // без архива шкала и отставание скрыты
    rerender({ api: makeApi({ archiveAvailable: false, archiveOn: false, prog, lagSec: 100 }) })
    expect(container.textContent).not.toContain('Фильм')
    expect(container.textContent).not.toContain('−')
  })

  it('снимает handle при размонтировании и прокручивает активную кнопку в зону видимости', () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    const { apiRef, unmount } = setup()
    expect(scroll).toHaveBeenCalled()
    expect(apiRef.current).not.toBeNull()
    unmount()
    expect(apiRef.current).toBeNull()
  })

  it('fmtHms форматирует отставание', () => {
    expect(fmtHms(0)).toBe('0:00:00')
    expect(fmtHms(3725)).toBe('1:02:05')
    expect(fmtHms(-10)).toBe('0:00:00')
    expect(fmtHms(48 * 3600 + 61.9)).toBe('48:01:01')
  })
})
