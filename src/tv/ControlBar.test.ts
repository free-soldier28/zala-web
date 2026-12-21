import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ControlBar } from './ControlBar'
import type { PlayerApi } from '../components/player/VideoPlayer'

const api: PlayerApi = {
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
  togglePlay() {},
  setMute() {},
  setVolume() {},
  unmute() {},
  stepArchive() {},
  seekTo() {},
  goLive() {},
  toggleFullscreen() {},
}

const channel = { id: 'ch-1', name: 'Канал', number: 1, hd: true } as never

function render() {
  return renderToStaticMarkup(
    createElement(ControlBar, {
      api,
      apiRef: { current: null },
      channel,
      programmes: [],
      onOpenChannels() {},
      onOpenProgramme() {},
      onOpenMenu() {},
    }),
  )
}

describe('ControlBar — ряд кнопок в одну строку со скрытым скроллом', () => {
  it('не переносит кнопки на вторую строку и скрывает полосу прокрутки', () => {
    const html = render()
    expect(html).not.toContain('flex-wrap')
    expect(html).toContain('overflow-x-auto')
    expect(html).toContain('scrollbar-width:none')
    expect(html).toContain('webkit-scrollbar')
  })

  it('все кнопки, включая «Меню», присутствуют в разметке', () => {
    const html = render()
    for (const id of ['fromStart', 'rewind60', 'play', 'forward60', 'goLive', 'mute', 'fav', 'channels', 'programme', 'menu']) {
      expect(html).toContain(`data-action="${id}"`)
    }
  })
})
