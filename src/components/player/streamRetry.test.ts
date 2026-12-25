import { describe, expect, it } from 'vitest'
import { describeHlsError, nextRetryDelay, STREAM_RETRY_DELAYS_MS } from './streamRetry'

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
