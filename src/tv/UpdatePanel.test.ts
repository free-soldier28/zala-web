import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { UpdatePanel } from './UpdatePanel'

describe('UpdatePanel — окно обновления APK', () => {
  it('закрытое окно ничего не рисует', () => {
    expect(renderToStaticMarkup(createElement(UpdatePanel, { open: false, onClose() {} }))).toBe('')
  })

  it('показывает заголовок и подсказку закрытия', () => {
    const html = renderToStaticMarkup(createElement(UpdatePanel, { open: true, onClose() {} }))
    expect(html).toContain('Обновление приложения')
    expect(html).toContain('OK или «назад» — закрыть')
    expect(html).toContain('role="dialog"')
  })
})
