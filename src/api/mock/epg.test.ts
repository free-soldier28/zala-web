import { describe, expect, it } from 'vitest'
import {
  allChannelIds,
  findProgrammeAt,
  getEpgDay,
  getEpgDayByChannel,
  getEpgRange,
} from './epg'
import { mockChannels } from './channels'

const DAY = 24 * 3600 * 1000

describe('getEpgDay / getEpgDayByChannel', () => {
  it('генерирует передачи на все сутки без разрывов и выходов за границы', () => {
    const date = new Date(2026, 11, 18, 13, 45)
    const day = getEpgDay('ch-1', date)
    const start = new Date(2026, 11, 18).getTime()

    expect(day.channelId).toBe('ch-1')
    expect(day.dateStart).toBe(start)
    expect(day.programmes.length).toBeGreaterThan(5)

    let prevStop = start
    day.programmes.forEach((p, i) => {
      expect(p.id).toBe(`ch-1-${start}-${i}`)
      expect(p.channelId).toBe('ch-1')
      expect(p.start).toBe(prevStop)
      expect(p.stop).toBeGreaterThan(p.start)
      expect(p.stop - p.start).toBeLessThanOrEqual(120 * 60 * 1000)
      // длительность кратна 15 минутам
      expect(p.stop - p.start).toBeGreaterThanOrEqual(15 * 60 * 1000)
      expect(p.title.length).toBeGreaterThan(0)
      expect([0, 6, 12, 16]).toContain(p.ageRating)
      prevStop = p.stop
    })
    expect(prevStop).toBe(start + DAY)
  })

  it('детерминирован для одного канала и дня', () => {
    const a = getEpgDay('ch-3', new Date(2026, 11, 18))
    const b = getEpgDay('ch-3', new Date(2026, 11, 18, 23, 59))
    expect(a).toEqual(b)
  })

  it('для getEpgDay используется жанр «Общие», а для канала — его жанр', () => {
    const day = getEpgDay('ch-1', new Date(2026, 11, 18))
    expect(day.programmes.every((p) => p.genre === 'Общие')).toBe(true)

    const sport = getEpgDayByChannel({ id: 'ch-1', genre: 'Спорт' }, new Date(2026, 11, 18))
    expect(sport.programmes.every((p) => p.genre === 'Спорт')).toBe(true)
    expect(sport.dateStart).toBe(day.dateStart)
  })

  it('неизвестный жанр канала не ломает генерацию', () => {
    const day = getEpgDayByChannel({ id: 'x', genre: 'Неизвестный' }, new Date(2026, 0, 1))
    expect(day.programmes.length).toBeGreaterThan(0)
    expect(day.programmes.every((p) => typeof p.title === 'string' && p.title.length > 0)).toBe(true)
  })
})

describe('getEpgRange', () => {
  it('возвращает дни × каналы в порядке день → канал', () => {
    const start = new Date(2026, 11, 18, 10, 0)
    const channels = [
      { id: 'a', genre: 'Кино' },
      { id: 'b', genre: 'Спорт' },
    ]
    const range = getEpgRange(channels, start, 3)

    expect(range).toHaveLength(6)
    expect(range.map((d) => [d.channelId, new Date(d.dateStart).getDate()])).toEqual([
      ['a', 18],
      ['b', 18],
      ['a', 19],
      ['b', 19],
      ['a', 20],
      ['b', 20],
    ])
    expect(range[1].programmes.every((p) => p.genre === 'Спорт')).toBe(true)
  })

  it('переход через конец месяца корректен', () => {
    const range = getEpgRange([{ id: 'a', genre: 'Общие' }], new Date(2026, 11, 31), 2)
    expect(new Date(range[1].dateStart).getDate()).toBe(1)
  })

  it('пустой список каналов или ноль дней дают пустой результат', () => {
    expect(getEpgRange([], new Date(2026, 11, 18), 3)).toEqual([])
    expect(getEpgRange([{ id: 'a', genre: 'Кино' }], new Date(2026, 11, 18), 0)).toEqual([])
  })
})

describe('findProgrammeAt', () => {
  const date = new Date(2026, 11, 18)
  const day = getEpgDayByChannel({ id: 'ch-1', genre: 'Кино' }, date)
  const p = day.programmes[0]

  it('находит передачу на полуинтервале [start, stop)', () => {
    expect(findProgrammeAt('ch-1', p.start, day.programmes)?.id).toBe(p.id)
    expect(findProgrammeAt('ch-1', p.stop - 1, day.programmes)?.id).toBe(p.id)
    // на границе окончания уже следующая передача
    expect(findProgrammeAt('ch-1', p.stop, day.programmes)?.id).toBe(day.programmes[1].id)
  })

  it('не находит передачу до начала и после окончания суток', () => {
    expect(findProgrammeAt('ch-1', p.start - 1, day.programmes)).toBeUndefined()
    expect(findProgrammeAt('ch-1', p.stop + DAY, day.programmes)).toBeUndefined()
  })

  it('учитывает канал', () => {
    expect(findProgrammeAt('other', p.start, day.programmes)).toBeUndefined()
  })
})

describe('allChannelIds', () => {
  it('совпадает со списком демо-каналов', () => {
    expect(allChannelIds).toEqual(mockChannels.map((c) => c.id))
  })
})
