import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { InfoCard } from './InfoCard'

const channel = { id: 'ch-1', name: 'Канал', number: 1, hd: true, logoUrl: null } as never

describe('InfoCard — плашка канала без фона при переключении', () => {
  it('не рисует затемняющую подложку/размытие поверх видео', () => {
    const html = renderToStaticMarkup(createElement(InfoCard, { channel }))
    expect(html).not.toContain('backdrop-blur')
    expect(html).not.toContain('bg-gradient-to-b')
    expect(html).not.toContain('bg-black')
  })
})
