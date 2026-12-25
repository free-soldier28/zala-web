/** Политика перезапуска HLS при фатальных ошибках и краткое описание причины. */

export const STREAM_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 8000] as const

/** Задержка перед повтором (1-based номер попытки); null — попытки кончились. */
export function nextRetryDelay(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > STREAM_RETRY_DELAYS_MS.length) return null
  return STREAM_RETRY_DELAYS_MS[attempt - 1]
}

export interface HlsErrorLike {
  type?: string
  details?: string
  reason?: string
  response?: { code?: number; text?: string }
  error?: { message?: string }
}

function srcHost(src: string): string {
  try {
    return new URL(src).host
  } catch {
    return ''
  }
}

/** Строка для логов/телеметрии: хост + тип/детали ошибки hls.js + HTTP-код. */
export function describeHlsError(data: HlsErrorLike | null | undefined, src: string): string {
  const parts: string[] = []
  const host = srcHost(src)
  if (host) parts.push(host)
  if (data?.type) parts.push(String(data.type))
  if (data?.details) parts.push(String(data.details))
  if (data?.reason) parts.push(String(data.reason))
  else if (data?.error?.message) parts.push(String(data.error.message))
  const code = data?.response?.code
  if (code) parts.push(`HTTP ${code}`)
  return parts.join(' ').slice(0, 200) || 'unknown stream error'
}
