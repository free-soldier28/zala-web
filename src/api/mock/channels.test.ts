import { describe, expect, it } from 'vitest'
import { mockChannels, mockCategories } from './channels'
import { MUTED_PALETTE } from './palette'

describe('mockChannels', () => {
  it('содержит 30 демо-каналов со сквозной нумерацией и id', () => {
    expect(mockChannels).toHaveLength(30)
    expect(mockChannels[0]).toMatchObject({ id: 'ch-1', number: 1 })
    expect(mockChannels[29]).toMatchObject({ id: 'ch-30', number: 30 })
    mockChannels.forEach((c, i) => {
      expect(c.id).toBe(`ch-${i + 1}`)
      expect(c.number).toBe(i + 1)
    })
  })

  it('убирает пробелы по краям названий', () => {
    expect(mockChannels.find((c) => c.name === 'Nickelodeon')?.name).toBe('Nickelodeon')
    expect(mockChannels.every((c) => c.name === c.name.trim())).toBe(true)
  })

  it('расставляет HD-флаг по данным seed', () => {
    const hd = mockChannels.filter((c) => c.hd).map((c) => c.name)
    expect(hd).toContain('Беларусь 5')
    expect(hd).toContain('Матч ТВ')
    expect(mockChannels.find((c) => c.name === 'Беларусь 1')?.hd).toBe(false)
  })

  it('циклически назначает палитру и демо-потоки', () => {
    mockChannels.forEach((c, i) => {
      expect(c.colorSeed).toBe(MUTED_PALETTE[i % MUTED_PALETTE.length])
      expect(c.streamUrl).toMatch(/^https:\/\//)
    })
    expect(mockChannels[0].streamUrl).toBe(mockChannels[4].streamUrl)
    expect(mockChannels[0].streamUrl).not.toBe(mockChannels[1].streamUrl)
  })

  it('не помечает демо-каналы как реальные и взрослые', () => {
    expect(mockChannels.every((c) => c.source === undefined && c.adult === undefined)).toBe(true)
  })
})

describe('mockCategories', () => {
  it('начинается со служебных категорий и содержит уникальные жанры', () => {
    expect(mockCategories.slice(0, 3)).toEqual(['Все', 'Избранное', 'HD'])
    const rest = mockCategories.slice(3)
    expect(new Set(rest).size).toBe(rest.length)
    expect(rest).toEqual([
      'Общедоступный пакет',
      'Спорт',
      'Кино',
      'Познавательные',
      'Детские',
      'Музыка',
      'Развлекательные',
    ])
  })
})
