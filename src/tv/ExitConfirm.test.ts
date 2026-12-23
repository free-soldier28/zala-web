import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ExitConfirm } from './ExitConfirm'

function render(choice: 'cancel' | 'exit' = 'cancel', open = true) {
  return renderToStaticMarkup(
    createElement(ExitConfirm, {
      open,
      choice,
      onCancel() {},
      onConfirm() {},
    }),
  )
}

describe('ExitConfirm — подтверждение полного закрытия', () => {
  it('показывает короткое предупреждение и выбор «Отмена» / «Закрыть»', () => {
    const html = render()
    expect(html).toContain('Закрыть приложение?')
    expect(html).toContain('Трансляция остановится.')
    expect(html).toContain('Отмена')
    expect(html).toContain('Закрыть')
    expect(html).toContain('role="dialog"')
    expect(html).not.toContain('←→')
  })

  it('по умолчанию выделена «Отмена», а не подтверждение выхода', () => {
    const html = render('cancel')
    expect(html).toMatch(/bg-white[^>]*>Отмена/)
    expect(html).not.toMatch(/font-semibold text-white ring-2 ring-white[^>]*>Закрыть/)
  })

  it('при выборе «Закрыть» выделяется кнопка подтверждения', () => {
    const html = render('exit')
    expect(html).toMatch(/bg-white font-semibold text-black ring-2 ring-white[^>]*>Закрыть/)
    expect(html).not.toContain('b3261e')
  })

  it('ничего не рендерит при open=false', () => {
    expect(render('cancel', false)).toBe('')
  })
})
