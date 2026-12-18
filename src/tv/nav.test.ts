import { describe, expect, it } from 'vitest'
import { cycleIndex, fmtHms } from './nav'

describe('cycleIndex — шаг по замкнутому списку', () => {
  it('ходит вперёд и назад', () => {
    expect(cycleIndex(5, 0, 1)).toBe(1)
    expect(cycleIndex(5, 4, 1)).toBe(0)
    expect(cycleIndex(5, 0, -1)).toBe(4)
    expect(cycleIndex(5, 2, 3)).toBe(0)
    expect(cycleIndex(5, 2, -3)).toBe(4)
  })

  it('не ломается на пустом и одноэлементном списках', () => {
    expect(cycleIndex(0, 0, 1)).toBe(0)
    expect(cycleIndex(1, 0, 1)).toBe(0)
    expect(cycleIndex(1, 0, -7)).toBe(0)
  })
})

describe('fmtHms — отставание от эфира', () => {
  it('часы, минуты, секунды', () => {
    expect(fmtHms(0)).toBe('0:00:00')
    expect(fmtHms(65)).toBe('0:01:05')
    expect(fmtHms(3600 + 2 * 60 + 3)).toBe('1:02:03')
    expect(fmtHms(48 * 3600)).toBe('48:00:00')
  })

  it('отрицательное и дробное не ломают формат', () => {
    expect(fmtHms(-5)).toBe('0:00:00')
    expect(fmtHms(90.7)).toBe('0:01:30')
  })
})
