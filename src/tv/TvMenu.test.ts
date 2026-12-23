import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TvMenu } from './TvMenu'

function render(extra: { onExitApp?: () => void } = {}) {
  return renderToStaticMarkup(
    createElement(TvMenu, {
      open: true,
      apiRef: { current: null },
      onToggleFullscreen() {},
      onOpenPairing() {},
      ...extra,
    }),
  )
}

describe('TvMenu — пункты сопряжения и обновления', () => {
  it('показывает «Сопряжение с HA» и «Обновление» в меню телевизора', () => {
    const html = render()
    expect(html).toContain('Сопряжение с HA')
    expect(html).toContain('Обновление')
    expect(html).toContain('role="menu"')
    expect(html).toContain('Проверка пульта')
  })

  it('не показывает «Закрыть приложение» без нативного моста', () => {
    expect(render()).not.toContain('Закрыть приложение')
  })

  it('показывает «Закрыть приложение» в нативной обёртке', () => {
    expect(render({ onExitApp() {} })).toContain('Закрыть приложение')
  })
})
