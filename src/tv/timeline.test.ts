import { describe, expect, it } from 'vitest'
import { timelineFor, timelineSegments } from './timeline'

describe('timelineSegments', () => {
  const progStart = 0
  const progStop = 3600_000

  it('архив покрывает всю передачу: цветной участок от начала до эфира', () => {
    const seg = timelineSegments({
      progStart, progStop, posTs: 1800_000, liveTs: 1800_000, archiveDepthSec: 48 * 3600,
    })
    expect(seg).toEqual({ dot: 50, seekLeft: 0, seekWidth: 50, live: 50 })
  })

  it('короткий архив: перематывается только последний час', () => {
    // передача 2,5 часа, архив 1 час, смотрим прямой эфир
    const stop = 9000_000
    const seg = timelineSegments({
      progStart: 0, progStop: stop, posTs: stop, liveTs: stop, archiveDepthSec: 3600,
    })
    expect(seg.seekLeft).toBeCloseTo(60)
    expect(seg.seekWidth).toBeCloseTo(40)
    expect(seg.dot).toBe(100)
    expect(seg.live).toBe(100)
  })

  it('в архиве точка левее края эфира, а цветной участок тянется до эфира', () => {
    const seg = timelineSegments({
      progStart, progStop, posTs: 600_000, liveTs: 1200_000, archiveDepthSec: 48 * 3600,
    })
    expect(seg.dot).toBeCloseTo(100 / 6)
    expect(seg.seekLeft).toBe(0)
    expect(seg.seekWidth).toBeCloseTo(100 / 3)
    expect(seg.live).toBeCloseTo(100 / 3)
  })

  it('начало передачи старше архива не перематывается', () => {
    // эфир на 4-м часу, архив 1 час → доступны последние 25% шкалы 4-часовой передачи
    const stop = 4 * 3600_000
    const seg = timelineSegments({
      progStart: 0, progStop: stop, posTs: stop, liveTs: stop, archiveDepthSec: 3600,
    })
    expect(seg.seekLeft).toBeCloseTo(75)
    expect(seg.seekWidth).toBeCloseTo(25)
  })

  it('без архива цветного участка нет', () => {
    const seg = timelineSegments({
      progStart, progStop, posTs: 1800_000, liveTs: 1800_000, archiveDepthSec: 0,
    })
    expect(seg.seekWidth).toBe(0)
  })

  it('позиция вне передачи прижимается к краям шкалы', () => {
    const before = timelineSegments({
      progStart, progStop, posTs: -5000, liveTs: -5000, archiveDepthSec: 3600,
    })
    expect(before.dot).toBe(0)
    expect(before.live).toBe(0)
    expect(before.seekWidth).toBe(0)

    const after = timelineSegments({
      progStart, progStop, posTs: progStop + 5000, liveTs: progStop + 5000, archiveDepthSec: 3600,
    })
    expect(after.dot).toBe(100)
    expect(after.live).toBe(100)
  })

  it('timelineFor переводит состояние плеера в проценты', () => {
    const prog = { start: 1000_000, stop: 4600_000 }
    // отставание 10 минут (600 с) при позиции 30 минут от начала
    const seg = timelineFor(prog, 1800, 600, 48 * 3600)
    expect(seg.dot).toBe(50)
    expect(seg.live).toBeCloseTo(66.67, 1)
    expect(seg.seekLeft).toBe(0)
    expect(seg.seekWidth).toBeCloseTo(66.67, 1)
  })
})
