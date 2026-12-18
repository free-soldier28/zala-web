import { readDeviceSignals, looksLikeTv } from './mode'

/** Строка отчёта диагностической страницы. */
export interface ProbeRow {
  label: string
  value: string
}

const YES = '✓'
const NO = '—'

/** Сведения об экране и браузере: о телевизоре их нельзя узнать удалённо. */
export function readProbeInfo(): ProbeRow[] {
  const signals = readDeviceSignals()
  const video = document.createElement('video')
  const MediaSource = (globalThis as { MediaSource?: { isTypeSupported(type: string): boolean } }).MediaSource

  let storage = NO
  try {
    localStorage.setItem('zala-web.probe', '1')
    localStorage.removeItem('zala-web.probe')
    storage = YES
  } catch { /* хранилище недоступно или переполнено */ }

  return [
    { label: 'Viewport (CSS px)', value: `${window.innerWidth} × ${window.innerHeight}` },
    { label: 'Screen (px)', value: `${window.screen.width} × ${window.screen.height}` },
    { label: 'DPR', value: String(window.devicePixelRatio) },
    { label: '1rem', value: getComputedStyle(document.documentElement).fontSize },
    { label: 'hover', value: signals.hover ? YES : NO },
    { label: 'touch', value: signals.touch ? YES : NO },
    { label: 'TV?', value: looksLikeTv(signals) ? YES : NO },
    { label: 'MediaSource (hls.js)', value: MediaSource ? (MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E,mp4a.40.2"') ? YES : '✗') : NO },
    { label: 'HLS native', value: video.canPlayType('application/vnd.apple.mpegurl') || NO },
    { label: 'localStorage', value: storage },
    { label: 'User-Agent', value: navigator.userAgent || NO },
  ]
}

/** Чем занят фокус в странице — видно, двигает ли браузер его сам. */
export function describeActiveElement(): string {
  const el = document.activeElement
  if (!el || el === document.body) return 'body'
  const text = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)
  return `${el.tagName.toLowerCase()}${text ? ` «${text}»` : ''}`
}
