import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { VideoPlayer } from './VideoPlayer'
import { VIDEO_POSTER } from './poster'

describe('VideoPlayer — фон пока нет стрима', () => {
  it('подставляет свою тёмную заглушку вместо стандартной картинки WebView', () => {
    expect(VIDEO_POSTER.startsWith('data:image/svg+xml')).toBe(true)
    const html = renderToStaticMarkup(
      createElement(VideoPlayer, { src: 'https://example.test/live.m3u8', title: 'Канал', tv: true }),
    )
    expect(html).toContain('poster="data:image/svg+xml')
    // стандартная белая кнопка Play не должна быть частью заглушки
    expect(decodeURIComponent(VIDEO_POSTER)).not.toContain('M8 5v14l11-7z')
  })
})
