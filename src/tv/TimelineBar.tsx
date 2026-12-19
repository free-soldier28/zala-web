import type { TimelineSegments } from './timeline'

interface Props {
  seg: TimelineSegments
}

/**
 * Шкала передачи в нейтральных серых тонах: светлый участок — то, что можно
 * перемотать (архив до края эфира), тёмный — недоступное (будущий эфир и то,
 * что старше архива). Единственная точка — позиция воспроизведения; отдельной
 * метки края эфира нет — её роль играет граница светлого и тёмного участков.
 */
export function TimelineBar({ seg }: Props) {
  return (
    <span className="relative block h-[0.35em] w-full rounded-full bg-white/15">
      {/* доступный для перемотки участок — светлее остальной шкалы */}
      <span
        className="absolute inset-y-0 rounded-full bg-white/50"
        style={{ left: `${seg.seekLeft}%`, width: `${seg.seekWidth}%` }}
      />
      {/* точка — где сейчас воспроизведение */}
      <span
        className="absolute top-1/2 h-[0.9em] w-[0.9em] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
        style={{ left: `${seg.dot}%` }}
      />
    </span>
  )
}
