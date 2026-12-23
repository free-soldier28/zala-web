import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import type { Programme } from '../api'
import { fmtTime, useT } from '../i18n'

interface Props {
  /** передачи за три дня (вчера/сегодня/завтра) */
  programmes: Programme[]
  /** куда панель отдаёт свой разбор клавиш (императивный handle) */
  apiRef: MutableRefObject<{ handleKey(key: string): boolean } | null>
  onSelect(p: Programme): void
}

/**
 * Панель программы текущего канала: список передач с курсором.
 * ↑↓ — передача, OK — смотреть с её начала (прошедшие — из архива).
 */
export function ProgrammePanel({ programmes, apiRef, onSelect }: Props) {
  const t = useT()
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setIndex(0) }, [programmes])

  // курсор всегда виден
  useEffect(() => {
    listRef.current?.children[Math.min(index, Math.max(0, programmes.length - 1))]?.scrollIntoView({ block: 'nearest' })
  }, [index, programmes.length])

  const handleKey = (key: string): boolean => {
    if (key === 'ArrowUp') { setIndex((i) => Math.max(0, i - 1)); return true }
    if (key === 'ArrowDown') { setIndex((i) => Math.min(Math.max(0, programmes.length - 1), i + 1)); return true }
    if (key === 'Enter' || key === ' ') { const p = programmes[index]; if (p) onSelect(p); return true }
    return false
  }
  apiRef.current = { handleKey }

  // размонтирование снимает handle; пустой массив — иначе cleanup после
  // каждого рендера обнулял бы handle и клавиши уходили мимо панели
  useEffect(() => () => { apiRef.current = null }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="absolute inset-y-0 right-0 z-20 flex w-[34%] flex-col border-l border-surface-3 bg-surface-1/95 backdrop-blur-sm"
      role="dialog"
      aria-label={t('channelSchedule')}
    >
      {/* снизу запас, чтобы последняя передача не уходила под подсказку пульта */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-[0.3em] pb-[3.5em]">
        {programmes.map((p, i) => {
          const isPast = p.stop < Date.now()
          const isCurrent = p.start <= Date.now() && p.stop > Date.now()
          return (
            <button
              key={p.id}
              onClick={() => onSelect(p)}
              className={`flex w-full items-baseline gap-[0.8em] px-[1em] py-[0.45em] text-left ${
                i === index ? 'bg-surface-2 ring-2 ring-inset ring-ink-1' : ''
              }`}
            >
              <span className={`shrink-0 font-mono text-[1em] tabular-nums ${isPast ? 'text-ink-3' : 'text-ink-2'}`}>
                {fmtTime(p.start)}
              </span>
              <span className={`min-w-0 flex-1 truncate text-[1.05em] ${isPast ? 'text-ink-3' : 'text-ink-1'}`}>
                {isCurrent && <span className="mr-[0.4em] inline-block h-[0.5em] w-[0.5em] rounded-full bg-live align-middle" />}
                {p.title}
              </span>
              {p.ageRating ? <span className="shrink-0 text-[0.85em] text-ink-3">{p.ageRating}+</span> : null}
            </button>
          )
        })}
        {!programmes.length && <p className="p-[1em] text-ink-2">{t('scheduleUnavailable')}</p>}
      </div>
    </div>
  )
}
