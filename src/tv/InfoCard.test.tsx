// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InfoCard } from './InfoCard'
import type { Channel, Programme } from '../api'

const channel: Channel = {
  id: 'ch-1',
  number: 7,
  name: 'Кино ТВ',
  category: 'Кино',
  genre: 'Кино',
  hd: true,
  colorSeed: 'abc',
  streamUrl: 'https://example.test/stream.m3u8',
}

const now: Programme = {
  id: 'p-1',
  channelId: 'ch-1',
  title: 'Вечерний фильм',
  genre: 'Кино',
  start: 1000,
  stop: 2000,
}

describe('InfoCard — полоска канала поверх видео', () => {
  afterEach(cleanup)

  it('показывает название передачи, канал, номер и метку HD', () => {
    const { container } = render(<InfoCard channel={channel} now={now} />)
    expect(screen.getByText('Вечерний фильм')).toBeTruthy()
    expect(screen.getByText('Кино ТВ')).toBeTruthy()
    expect(screen.getByText('HD')).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    expect(container.innerHTML).toContain('opacity-100')
  })

  it('без текущей передачи показывает общую подпись «Каналы»', () => {
    render(<InfoCard channel={{ ...channel, hd: false }} />)
    expect(screen.getByText('Каналы')).toBeTruthy()
    expect(screen.queryByText('HD')).toBeNull()
  })

  it('в состоянии ending плавно скрывается', () => {
    const { container } = render(<InfoCard channel={channel} now={now} ending />)
    expect(container.innerHTML).toContain('opacity-0')
    expect(container.innerHTML).not.toContain('opacity-100')
  })

  it('показывает логотип и прячет его при ошибке загрузки', () => {
    const { container } = render(
      <InfoCard channel={{ ...channel, logoUrl: 'https://example.test/logo.png' }} now={now} />,
    )
    const img = container.querySelector('img')
    expect(img).toBeTruthy()
    expect(img!.getAttribute('src')).toBe('https://example.test/logo.png')
    fireEvent.error(img!)
    expect((img as HTMLImageElement).style.display).toBe('none')
  })

  it('без logoUrl не выводит картинку', () => {
    const { container } = render(<InfoCard channel={channel} />)
    expect(container.querySelector('img')).toBeNull()
  })
})
