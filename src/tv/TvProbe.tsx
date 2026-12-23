import { useEffect, useState } from 'react'
import type { Route } from '../layouts/MainLayout'
import { useT } from '../i18n'
import { tvKey, type TvKey } from './keys'
import { isTvDevice, useTvMode } from './mode'
import { describeActiveElement, readProbeInfo, type ProbeRow } from './probe'

const KEPT_EVENTS = 8

interface LoggedEvent {
  id: number
  key: string
  code: string
  keyCode: string
  repeat: boolean
  remote: TvKey | null
}

/**
 * Диагностическая страница для телевизора: показывает размер окна, плотность
 * пикселей, возможности браузера и коды кнопок пульта. Открывается по адресу
 * с #/tv-probe — экран фотографируют на телефон и сверяют с ожиданиями.
 */
export function TvProbe({ navigate }: { navigate: (r: Route) => void }) {
  const t = useT()
  const mode = useTvMode((s) => s.mode)
  const setMode = useTvMode((s) => s.setMode)
  const [rows] = useState<ProbeRow[]>(() => readProbeInfo())
  const [events, setEvents] = useState<LoggedEvent[]>([])
  const [focus, setFocus] = useState(() => describeActiveElement())

  useEffect(() => {
    let nextId = 1
    let exitTimer: number | null = null
    const clearExitTimer = () => {
      if (exitTimer !== null) {
        window.clearTimeout(exitTimer)
        exitTimer = null
      }
    }
    const push = (event: Omit<LoggedEvent, 'id'>) =>
      setEvents((prev) => [...prev.slice(-(KEPT_EVENTS - 1)), { ...event, id: nextId++ }])

    const onKey = (e: KeyboardEvent) => {
      // страница не должна прокручиваться, а «OK» — нажимать ссылки
      e.preventDefault()
      push({ key: e.key, code: e.code, keyCode: String(e.keyCode), repeat: e.repeat, remote: tvKey(e) })
      // «назад» удерживают 3 секунды, чтобы выйти в плеер (обычное нажатие — только диагностика)
      if (e.key === 'Escape' && !e.repeat) {
        clearExitTimer()
        exitTimer = window.setTimeout(() => {
          exitTimer = null
          navigate('player')
        }, 3000)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        clearExitTimer()
      }
    }
    const onClick = (e: MouseEvent) =>
      push({ key: `click ${Math.round(e.clientX)},${Math.round(e.clientY)}`, code: '', keyCode: '', repeat: false, remote: null })
    const onFocus = () => setFocus(describeActiveElement())

    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('click', onClick)
    document.addEventListener('focusin', onFocus)
    return () => {
      clearExitTimer()
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('click', onClick)
      document.removeEventListener('focusin', onFocus)
    }
  }, [navigate])

  // размеры заданы в долях экрана, а не в rem: страницу читают с фотографии
  const text = { fontSize: 'clamp(13px, 2.6vh, 44px)', lineHeight: 1.4 }
  const cell = 'whitespace-nowrap px-[1.2em] py-[0.15em] text-right'

  return (
    <div className="fixed inset-0 overflow-auto bg-surface p-[4vh] text-ink-1" style={text}>
      <h1 className="mb-[0.6em] text-[1.5em] font-bold">{t('probeTitle')}</h1>
      <p className="mb-[1em] opacity-80">{t('probeExitHint')}</p>

      <div className="mb-[1em] flex flex-wrap gap-[0.6em]">
        {mode !== 'tv' && (
          <button
            onClick={() => { setMode('tv'); navigate('player') }}
            className="rounded-[0.4em] bg-ink-1 px-[1em] py-[0.4em] font-semibold text-surface"
          >
            {t('enableTvUi')}
          </button>
        )}
        {!isTvDevice() && mode !== 'desktop' && (
          <button
            onClick={() => { setMode('desktop'); navigate('player') }}
            className="rounded-[0.4em] bg-surface-2 px-[1em] py-[0.4em] font-semibold text-ink-1"
          >
            {t('desktopUi')}
          </button>
        )}
        <button
          onClick={() => navigate('player')}
          className="rounded-[0.4em] bg-surface-2 px-[1em] py-[0.4em] font-semibold text-ink-1"
        >
          {t('backToPlayer')}
        </button>
      </div>

      <div className="grid gap-[1.5em]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(34em, 1fr))' }}>
        <table className="self-start">
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td className={`${cell} opacity-60`}>{row.label}</td>
                <td className="px-[0.8em] py-[0.15em] break-all font-mono">{row.value}</td>
              </tr>
            ))}
            <tr>
              <td className={`${cell} opacity-60`}>{t('probeFocus')}</td>
              <td className="px-[0.8em] py-[0.15em] font-mono">{focus}</td>
            </tr>
          </tbody>
        </table>

        <div>
          <p className="mb-[0.5em] opacity-80">{t('probeKeys')}</p>
          <div className="rounded-[0.4em] bg-surface-2 p-[0.6em] font-mono">
            <div className="grid grid-cols-[9em_9em_5em_5em_1fr] gap-x-[0.6em] opacity-60">
              <span>key</span><span>code</span><span>keyCode</span><span>repeat</span><span>remote</span>
            </div>
            {events.length === 0 && <div className="mt-[0.5em] opacity-40">…</div>}
            {events.map((event) => (
              <div key={event.id} className="grid grid-cols-[9em_9em_5em_5em_1fr] gap-x-[0.6em]">
                <span>{event.key}</span>
                <span>{event.code || '—'}</span>
                <span>{event.keyCode || '—'}</span>
                <span>{event.repeat ? '✓' : ''}</span>
                <span className="font-sans font-bold text-[#e5604f]">{event.remote ?? ''}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
