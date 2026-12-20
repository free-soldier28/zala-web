import { describe, expect, it } from 'vitest'
import { appendChannelDigit, findChannelByNumber } from './digits'

const channels = [
  { id: 'a', number: 1, adult: false },
  { id: 'b', number: 15, adult: false },
  { id: 'c', number: 152, adult: false },
  { id: 'd', number: 999, adult: true },
]

describe('appendChannelDigit — ввод номера канала', () => {
  it('накапливает 1–3 цифры', () => {
    expect(appendChannelDigit('', '1')).toEqual({ next: '1', complete: false })
    expect(appendChannelDigit('1', '5')).toEqual({ next: '15', complete: false })
    expect(appendChannelDigit('15', '2')).toEqual({ next: '152', complete: true })
  })

  it('четвёртая цифра начинает новый номер', () => {
    expect(appendChannelDigit('152', '7')).toEqual({ next: '7', complete: false })
  })
})

describe('findChannelByNumber — двух- и трёхзначные каналы', () => {
  it('находит однозначный, двузначный и трёхзначный номер', () => {
    expect(findChannelByNumber(channels, '1')?.id).toBe('a')
    expect(findChannelByNumber(channels, '15')?.id).toBe('b')
    expect(findChannelByNumber(channels, '152')?.id).toBe('c')
  })

  it('не находит несуществующий номер и скрытый взрослый канал', () => {
    expect(findChannelByNumber(channels, '99')).toBeUndefined()
    expect(findChannelByNumber(channels, '999')).toBeUndefined()
    expect(findChannelByNumber(channels, '')).toBeUndefined()
    expect(findChannelByNumber(channels, '1a')).toBeUndefined()
  })
})
