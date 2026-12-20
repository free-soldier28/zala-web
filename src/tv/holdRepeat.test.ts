import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHoldRepeater, type HoldDir } from './holdRepeat'

describe('createHoldRepeater — удержание ↑↓ с остановкой на отпускании', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-01-01T00:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  function setup() {
    const steps: HoldDir[] = []
    const r = createHoldRepeater((dir) => steps.push(dir))
    return { steps, r }
  }

  it('первое нажатие переключает сразу, автоповтор — после паузы', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    expect(steps).toEqual([1])
    vi.advanceTimersByTime(349)
    expect(steps).toEqual([1])
    vi.advanceTimersByTime(1)
    expect(steps).toEqual([1, 1])
    vi.advanceTimersByTime(220)
    expect(steps).toEqual([1, 1, 1])
  })

  it('удержание: repeat-события поддерживают автоповтор, но не шагают сами', () => {
    const { steps, r } = setup()
    r.onKeyDown(-1, false)
    expect(steps).toEqual([-1])
    for (let i = 0; i < 7; i++) {
      vi.advanceTimersByTime(50)
      r.onKeyDown(-1, true)
    }
    // 350 мс прошло к моменту 7-го heartbeat — таймер сделал один шаг
    expect(steps).toEqual([-1, -1])
  })

  it('настоящий keyup останавливает переключение сразу', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    for (let i = 0; i < 8; i++) {
      vi.advanceTimersByTime(50)
      r.onKeyDown(1, true)
    }
    expect(r.isHolding()).toBe(true)
    r.onKeyUp(1, true) // новый APK: отпускание пришло сразу после последнего heartbeat
    expect(r.isHolding()).toBe(false)
    const before = steps.length
    vi.advanceTimersByTime(2000)
    expect(steps.length).toBe(before)
  })

  it('старый APK: синтетический keyup не останавливает удержание', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    r.onKeyUp(1) // синхронный keyup старого враппера
    expect(r.isHolding()).toBe(true)
    vi.advanceTimersByTime(300)
    r.onKeyDown(1, true)
    r.onKeyUp(1)
    vi.advanceTimersByTime(50)
    expect(steps).toEqual([1, 1])
  })

  it('старый APK: без repeat-событий автоповтор останавливается по таймауту', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    vi.advanceTimersByTime(300)
    r.onKeyDown(1, true) // последнее сердцебиение перед отпусканием
    vi.advanceTimersByTime(50) // 350 мс: шаг
    expect(steps).toEqual([1, 1])
    vi.advanceTimersByTime(220) // 570 мс: heartbeat устарел > 150 мс — стоп без шага
    expect(steps).toEqual([1, 1])
    expect(r.isHolding()).toBe(false)
  })

  it('смена направления на лету начинает новое удержание', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    vi.advanceTimersByTime(100)
    r.onKeyDown(-1, true)
    expect(steps).toEqual([1, -1])
    expect(r.isHolding()).toBe(true)
  })
})
