import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import {
  createRecoveryTracker,
  describeHlsError,
  nextRetryDelay,
  RECOVERY_PLAYING_MS,
  RECOVERY_PROGRESS_SEC,
  STREAM_RETRY_DELAYS_MS,
} from './streamRetry'

describe('streamRetry', () => {
  it('даёт задержки по попыткам и null после исчерпания', () => {
    expect(nextRetryDelay(1)).toBe(STREAM_RETRY_DELAYS_MS[0])
    expect(nextRetryDelay(2)).toBe(STREAM_RETRY_DELAYS_MS[1])
    expect(nextRetryDelay(STREAM_RETRY_DELAYS_MS.length)).toBe(
      STREAM_RETRY_DELAYS_MS[STREAM_RETRY_DELAYS_MS.length - 1],
    )
    expect(nextRetryDelay(STREAM_RETRY_DELAYS_MS.length + 1)).toBeNull()
    expect(nextRetryDelay(0)).toBeNull()
    expect(nextRetryDelay(1.5)).toBeNull()
  })

  it('описывает ошибку hls.js c хостом, деталями и HTTP-кодом', () => {
    const text = describeHlsError(
      {
        type: 'networkError',
        details: 'manifestLoadError',
        reason: 'timeout',
        response: { code: 503 },
      },
      'https://mfe.svc.ott.zala.by/hls/CH_HLS/variant.m3u8',
    )
    expect(text).toContain('mfe.svc.ott.zala.by')
    expect(text).toContain('networkError')
    expect(text).toContain('manifestLoadError')
    expect(text).toContain('timeout')
    expect(text).toContain('HTTP 503')
  })

  it('не падает на пустых данных и режет длинную строку', () => {
    expect(describeHlsError(null, 'not-a-url')).toBe('unknown stream error')
    const long = describeHlsError({ error: { message: 'x'.repeat(500) } }, 'https://example.test/a.m3u8')
    expect(long.length).toBeLessThanOrEqual(200)
  })
})

describe('createRecoveryTracker — подтверждение восстановления', () => {
  let recovered: Mock<() => void>

  beforeEach(() => {
    vi.useFakeTimers()
    recovered = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('до первого сбоя (reset) не реагирует на воспроизведение', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.playing()
    tracker.progress(100)
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS * 2)
    expect(recovered).not.toHaveBeenCalled()
  })

  it('одно только событие play не подтверждает восстановление', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.playing()
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS - 1)
    expect(recovered).not.toHaveBeenCalled()
  })

  it('подтверждает, когда позиция продвинулась на 5 секунд', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.progress(120)
    tracker.progress(120 + RECOVERY_PROGRESS_SEC - 0.1)
    expect(recovered).not.toHaveBeenCalled()
    tracker.progress(120 + RECOVERY_PROGRESS_SEC)
    expect(recovered).toHaveBeenCalledTimes(1)
  })

  it('подтверждает по 10 секундам непрерывного воспроизведения и делает это один раз', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.playing()
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS)
    expect(recovered).toHaveBeenCalledTimes(1)
    // после подтверждения повторных срабатываний нет, даже если таймеры идут дальше
    tracker.progress(50)
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS * 3)
    expect(recovered).toHaveBeenCalledTimes(1)
  })

  it('остановка (пауза, ожидание данных) снимает отсчёт «10 с подряд», но держит точку отсчёта позиции', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.progress(10)
    tracker.playing()
    vi.advanceTimersByTime(8000)
    tracker.interrupt()
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS * 2)
    expect(recovered).not.toHaveBeenCalled()

    // отсчёт времени начинается заново, а пройденные секунды не забываются
    tracker.progress(13)
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS - 1)
    expect(recovered).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(recovered).toHaveBeenCalledTimes(1)
  })

  it('после нового сбоя ждёт подтверждения заново', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.progress(0)
    tracker.progress(RECOVERY_PROGRESS_SEC + 1)
    expect(recovered).toHaveBeenCalledTimes(1)

    tracker.reset()
    // позиция снова считается с первой после сбоя
    tracker.progress(100)
    expect(recovered).toHaveBeenCalledTimes(1)
    tracker.progress(100 + RECOVERY_PROGRESS_SEC - 0.5)
    expect(recovered).toHaveBeenCalledTimes(1)
    tracker.progress(100 + RECOVERY_PROGRESS_SEC)
    expect(recovered).toHaveBeenCalledTimes(2)
  })

  it('interrupt снимает таймер: после размонтирования или смены потока колбэк не срабатывает', () => {
    const tracker = createRecoveryTracker(recovered)
    tracker.reset()
    tracker.playing()
    tracker.interrupt()
    vi.advanceTimersByTime(RECOVERY_PLAYING_MS * 2)
    expect(recovered).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
