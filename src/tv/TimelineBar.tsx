import type { TimelineSegments } from './timeline'

interface Props {
  seg: TimelineSegments
  /** в архиве показываем отметку края эфира — правее передача ещё не вышла */
  archiveOn?: boolean
}

/**
 * Шкала передачи: цветной участок — то, что можно перемотать (в пределах
 * архива и до прямого эфира), серый — недоступное; белая точка — позиция
 * воспроизведения, тонкая риска — край эфира.
 */
export function TimelineBar({ seg, archiveOn = false }: Props) {
  return (
    <span className="relative block h-[0.35em] w-full rounded-full bg-white/20">
      {/* доступный для перемотки участок */}
      <span
        className="absolute inset-y-0 rounded-full bg-live"
        style={{ left: `${seg.seekLeft}%`, width: `${seg.seekWidth}%` }}
      />
      {archiveOn && seg.live < 100 && (
        <span
          className="absolute top-1/2 h-[0.75em] w-[0.12em] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80"
          style={{ left: `${seg.live}%` }}
        />
      )}
      {/* точка — где сейчас воспроизведение */}
      <span
        className="absolute top-1/2 h-[0.9em] w-[0.9em] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
        style={{ left: `${seg.dot}%` }}
      />
    </span>
  )
}
