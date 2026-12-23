// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LangSwitch } from './LangSwitch'
import { useLang } from '../../i18n'

beforeEach(() => {
  localStorage.clear()
  act(() => {
    useLang.getState().setLang('ru')
  })
})

afterEach(() => {
  cleanup()
  act(() => {
    useLang.getState().setLang('ru')
  })
})

describe('LangSwitch', () => {
  it('показывает текущий язык и закрытое меню', () => {
    render(<LangSwitch />)

    const trigger = screen.getByRole('button', { name: 'Язык: Русский' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('title')).toBe('Язык')
    expect(trigger.textContent).toContain('RU')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('открывает список из трёх языков с отмеченным текущим', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))

    const listbox = screen.getByRole('listbox', { name: 'Язык' })
    expect(listbox).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Язык: Русский' }).getAttribute('aria-expanded')).toBe('true')

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options.map((o) => o.textContent)).toEqual(['РусскийRU', 'EnglishEN', 'БеларускаяBE'])
    expect(options[0].getAttribute('aria-selected')).toBe('true')
    expect(options[1].getAttribute('aria-selected')).toBe('false')
    expect(options[2].getAttribute('aria-selected')).toBe('false')
  })

  it('переключает язык, запоминает выбор и закрывает меню', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    fireEvent.click(screen.getByRole('button', { name: /English/ }))

    expect(localStorage.getItem('zala-web.lang')).toBe('en')
    expect(useLang.getState().lang).toBe('en')
    expect(screen.queryByRole('listbox')).toBeNull()
    const trigger = screen.getByRole('button', { name: 'Language: English' })
    expect(trigger.textContent).toContain('EN')
    expect(trigger.getAttribute('title')).toBe('Language')
  })

  it('выбирает белорусский и помечает его в списке при повторном открытии', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    fireEvent.click(screen.getByRole('button', { name: /Беларуская/ }))

    expect(useLang.getState().lang).toBe('be')
    fireEvent.click(screen.getByRole('button', { name: 'Мова: Беларуская' }))
    expect(screen.getAllByRole('option')[2].getAttribute('aria-selected')).toBe('true')
  })

  it('закрывается по клику вне меню', () => {
    render(
      <div>
        <button type="button">снаружи</button>
        <LangSwitch />
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    expect(screen.getByRole('listbox')).not.toBeNull()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'снаружи' }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('не закрывается по клику внутри меню', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))

    fireEvent.pointerDown(screen.getByRole('listbox'))
    expect(screen.getByRole('listbox')).not.toBeNull()
  })

  it('закрывается по Escape и по кнопке «Назад»', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    fireEvent.keyDown(document, { key: 'Back' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('игнорирует другие клавиши', () => {
    render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))

    fireEvent.keyDown(document, { key: 'a' })
    expect(screen.getByRole('listbox')).not.toBeNull()
  })

  it('снимает обработчики после закрытия и размонтирования', () => {
    const { unmount } = render(<LangSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(() => fireEvent.keyDown(document, { key: 'Escape' })).not.toThrow()

    fireEvent.click(screen.getByRole('button', { name: 'Язык: Русский' }))
    unmount()
    expect(() => fireEvent.keyDown(document, { key: 'Escape' })).not.toThrow()
  })
})
