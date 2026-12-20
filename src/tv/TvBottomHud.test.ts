import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TvBottomHud } from './TvBottomHud'

/**
 * Нижняя полоса должна лежать поверх картинки (absolute), а не быть
 * flex-элементом в колонке плеера — иначе она уменьшает высоту видео,
 * и object-contain сжимает картинку с боков и снизу.
 */
describe('TvBottomHud — нижняя полоса поверх видео', () => {
  it('спозиционирована абсолютно у нижнего края и не сжимает видео', () => {
    const html = renderToStaticMarkup(
      createElement(TvBottomHud, {
        visible: true,
        ending: false,
        timeline: createElement('span', null, 'timeline'),
        hint: 'подсказка',
      }),
    )
    expect(html).toContain('absolute')
    expect(html).toContain('bottom-0')
    expect(html).toContain('inset-x-0')
    expect(html).toContain('z-30')
    expect(html).not.toContain('shrink-0')
  })

  it('таймлайн и подсказка находятся в одном оверлее', () => {
    const html = renderToStaticMarkup(
      createElement(TvBottomHud, {
        visible: true,
        ending: false,
        timeline: createElement('span', null, 'timeline'),
        hint: 'подсказка',
      }),
    )
    const rootStart = html.indexOf('absolute')
    expect(rootStart).toBeGreaterThanOrEqual(0)
    expect(html.indexOf('timeline')).toBeGreaterThan(rootStart)
    expect(html.indexOf('подсказка')).toBeGreaterThan(rootStart)
  })

  it('в скрытом состоянии не рендерится', () => {
    expect(renderToStaticMarkup(createElement(TvBottomHud, { visible: false, ending: false, hint: 'x' }))).toBe('')
  })
})
