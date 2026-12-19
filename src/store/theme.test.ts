import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('useTheme', () => {
  beforeEach(() => localStorage.clear())

  it('тёмная по умолчанию; переключение запоминается', async () => {
    vi.resetModules()
    const { useTheme } = await import('./theme')
    expect(useTheme.getState().dark).toBe(true)

    useTheme.getState().toggle()
    expect(useTheme.getState().dark).toBe(false)
    expect(localStorage.getItem('zala-web.theme')).toBe('light')

    vi.resetModules()
    const again = await import('./theme')
    expect(again.useTheme.getState().dark).toBe(false)
  })

  it('явно сохранённая тёмная тема читается', async () => {
    localStorage.setItem('zala-web.theme', 'dark')
    vi.resetModules()
    const { useTheme } = await import('./theme')

    expect(useTheme.getState().dark).toBe(true)
  })
})
