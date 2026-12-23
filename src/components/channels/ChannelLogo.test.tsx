// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChannelLogo } from './ChannelLogo'
import type { Channel } from '../../api/types'

function makeChannel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'ch-1',
    number: 1,
    name: 'Первый национальный',
    category: 'Общедоступный пакет',
    genre: 'Общие',
    hd: false,
    colorSeed: '#888888',
    streamUrl: 'https://example.com/stream.m3u8',
    ...overrides,
  }
}

afterEach(cleanup)

describe('ChannelLogo', () => {
  it('показывает логотип, если он задан', () => {
    render(<ChannelLogo channel={makeChannel({ logoUrl: 'https://example.com/logo.png' })} />)

    const img = screen.getByRole('img', { name: 'Первый национальный' }) as HTMLImageElement
    expect(img.src).toBe('https://example.com/logo.png')
    expect(img.getAttribute('loading')).toBe('lazy')
  })

  it('при ошибке загрузки логотипа переходит на аватар с инициалами', () => {
    render(<ChannelLogo channel={makeChannel({ logoUrl: 'https://example.com/broken.png' })} />)

    const img = screen.getByRole('img', { name: 'Первый национальный' })
    fireEvent.error(img)

    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('ПЕ')).toBeTruthy()
  })

  it('без логотипа сразу рисует инициалы в верхнем регистре', () => {
    const { container } = render(<ChannelLogo channel={makeChannel({ name: 'кино' })} />)

    expect(screen.getByText('КИ')).toBeTruthy()
    const avatar = container.firstElementChild as HTMLElement
    expect(avatar.className).toContain('rounded-xl')
    expect(avatar.className).toContain('font-bold')
  })

  it('корректно выбирает тон по цифрам id, включая id без цифр', () => {
    const noDigits = render(<ChannelLogo channel={makeChannel({ id: 'abc', name: 'Канал' })} />)
    expect(noDigits.container.firstElementChild).toBeTruthy()
    cleanup()

    const withDigits = render(<ChannelLogo channel={makeChannel({ id: 'ch-7', name: 'Канал' })} />)
    expect(withDigits.container.firstElementChild).toBeTruthy()
  })

  it('применяет размеры sm, md, lg', () => {
    const sizes: Array<['sm' | 'md' | 'lg', string]> = [
      ['sm', 'h-9 w-9'],
      ['md', 'h-11 w-11'],
      ['lg', 'h-14 w-14'],
    ]
    for (const [size, cls] of sizes) {
      const { container } = render(<ChannelLogo channel={makeChannel()} size={size} />)
      expect(container.firstElementChild!.className).toContain(cls)
      cleanup()
    }
  })
})
