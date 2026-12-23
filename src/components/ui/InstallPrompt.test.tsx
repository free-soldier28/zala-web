// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { InstallPrompt } from './InstallPrompt'
import { useLang } from '../../i18n'

interface PromptEvent extends Event {
  prompt: ReturnType<typeof vi.fn>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function makePromptEvent(outcome: 'accepted' | 'dismissed' = 'accepted'): PromptEvent {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as PromptEvent
  event.prompt = vi.fn(async () => {})
  event.userChoice = Promise.resolve({ outcome })
  return event
}

function firePrompt(event: PromptEvent) {
  act(() => {
    window.dispatchEvent(event)
  })
}

const realMatchMedia = window.matchMedia

beforeEach(() => {
  localStorage.clear()
  useLang.getState().setLang('ru')
})

afterEach(() => {
  cleanup()
  window.matchMedia = realMatchMedia
  useLang.getState().setLang('ru')
  vi.restoreAllMocks()
})

describe('InstallPrompt', () => {
  it('ничего не рендерит, пока браузер не предложил установку', () => {
    const { container } = render(<InstallPrompt />)
    expect(container.childNodes).toHaveLength(0)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('показывает кнопку после beforeinstallprompt и перехватывает баннер', () => {
    render(<InstallPrompt />)
    const event = makePromptEvent()

    firePrompt(event)

    expect(event.defaultPrevented).toBe(true)
    const button = screen.getByRole('button', { name: 'Установить приложение' })
    expect(button.getAttribute('title')).toBe('Установить приложение')
  })

  it('при согласии вызывает prompt, скрывает кнопку и запоминает установку', async () => {
    render(<InstallPrompt />)
    const event = makePromptEvent('accepted')
    firePrompt(event)

    const button = screen.getByRole('button', { name: 'Установить приложение' })
    await act(async () => {
      fireEvent.click(button)
    })

    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button')).toBeNull()

    // после установки новый баннер установки не показывается
    firePrompt(makePromptEvent())
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('при отказе скрывает кнопку, но следующий баннер снова покажет её', async () => {
    render(<InstallPrompt />)
    const event = makePromptEvent('dismissed')
    firePrompt(event)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Установить приложение' }))
    })
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button')).toBeNull()

    firePrompt(makePromptEvent('dismissed'))
    expect(screen.getByRole('button', { name: 'Установить приложение' })).not.toBeNull()
  })

  it('скрывает кнопку после события appinstalled', () => {
    render(<InstallPrompt />)
    firePrompt(makePromptEvent())
    expect(screen.getByRole('button')).not.toBeNull()

    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('не показывает кнопку, если приложение уже открыто в standalone-режиме', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(display-mode: standalone)',
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return false },
    })) as unknown as typeof window.matchMedia

    render(<InstallPrompt />)
    firePrompt(makePromptEvent())

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('переводит подпись при смене языка интерфейса', () => {
    render(<InstallPrompt />)
    firePrompt(makePromptEvent())
    expect(screen.getByRole('button', { name: 'Установить приложение' })).not.toBeNull()

    act(() => {
      useLang.getState().setLang('en')
    })

    expect(screen.getByRole('button', { name: 'Install app' })).not.toBeNull()
  })

  it('снимает подписки на события при размонтировании', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<InstallPrompt />)

    unmount()

    const removed = removeSpy.mock.calls.map((c) => c[0])
    expect(removed).toContain('beforeinstallprompt')
    expect(removed).toContain('appinstalled')
  })
})
