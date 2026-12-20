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

  it('одиночное нажатие переключает один канал и не запускает бесконечный цикл', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    expect(steps).toEqual([1])
    vi.advanceTimersByTime(5000)
    expect(steps).toEqual([1])
    expect(r.isHolding()).toBe(true) // до keyup/таймаута, но шагов больше нет
  })

  it('удержание: первый repeat запускает автоповтор, repeat-события — только heartbeats', () => {
    const { steps, r } = setup()
    r.onKeyDown(-1, false)
    expect(steps).toEqual([-1])
    vi.advanceTimersByTime(500) // системная задержка повтора пульта
    r.onKeyDown(-1, true)
    expect(steps).toEqual([-1, -1])
    for (let i = 0; i < 2; i++) {
      vi.advanceTimersByTime(100)
      r.onKeyDown(-1, true)
    }
    vi.advanceTimersByTime(20) // 220 мс с первого repeat — шаг таймера
    // один шаг таймера, а не по шагу на каждый repeat
    expect(steps).toEqual([-1, -1, -1])
  })

  it('настоящий keyup останавливает переключение сразу', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    vi.advanceTimersByTime(500)
    r.onKeyDown(1, true)
    for (let i = 0; i < 4; i++) {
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
    vi.advanceTimersByTime(500)
    r.onKeyDown(1, true)
    r.onKeyUp(1)
    expect(steps).toEqual([1, 1])
    vi.advanceTimersByTime(220)
    // heartbeat был только на repeat 500 мс; к 720 мс он устарел — стоп
    expect(steps).toEqual([1, 1])
    expect(r.isHolding()).toBe(false)
  })

  it('старый APK: без repeat-событий автоповтор останавливается по таймауту', () => {
    const { steps, r } = setup()
    r.onKeyDown(1, false)
    vi.advanceTimersByTime(500)
    r.onKeyDown(1, true) // последнее сердцебиение перед отпусканием
    expect(steps).toEqual([1, 1])
    vi.advanceTimersByTime(220) // heartbeat устарел > 150 мс — стоп без шага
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
