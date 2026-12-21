import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PairingPanel } from './PairingPanel'

describe('PairingPanel — окно сопряжения по коду', () => {
  it('закрытое окно ничего не рисует', () => {
    expect(renderToStaticMarkup(createElement(PairingPanel, { open: false, onClose() {} }))).toBe('')
  })

  it('показывает заголовок, подпись кода, ожидание и подсказку закрытия', () => {
    const html = renderToStaticMarkup(createElement(PairingPanel, { open: true, onClose() {} }))
    expect(html).toContain('Сопряжение с Home Assistant')
    expect(html).toContain('Временный код')
    expect(html).toContain('Ожидание подключения…')
    expect(html).toContain('OK или «назад» — закрыть')
    expect(html).toContain('role="dialog"')
  })
})
