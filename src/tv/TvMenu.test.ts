import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TvMenu } from './TvMenu'

function render() {
  return renderToStaticMarkup(
    createElement(TvMenu, {
      open: true,
      apiRef: { current: null },
      onToggleFullscreen() {},
      onOpenPairing() {},
    }),
  )
}

describe('TvMenu — пункт сопряжения с HA', () => {
  it('показывает пункт «Сопряжение с HA» в меню телевизора', () => {
    const html = render()
    expect(html).toContain('Сопряжение с HA')
    expect(html).toContain('role="menu"')
    expect(html).toContain('Проверка пульта')
  })
})
