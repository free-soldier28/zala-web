/**
 * Геометрия шкалы передачи под пульт. Шкала идёт от начала передачи до конца;
 * перематывать можно только в пределах архива канала и не дальше прямого эфира:
 * этот участок рисуется цветом, остальное (будущее и то, что старше архива) —
 * серым. Точка показывает, где сейчас воспроизведение.
 */
export interface TimelineSegments {
  /** позиция воспроизведения, % ширины шкалы */
  dot: number
  /** доступный для перемотки участок: отступ слева и ширина, % */
  seekLeft: number
  seekWidth: number
  /** край прямого эфира, % (правее — передача ещё не вышла) */
  live: number
}

export interface TimelineInput {
  progStart: number
  progStop: number
  /** момент воспроизведения, мс */
  posTs: number
  /** край прямого эфира, мс */
  liveTs: number
  /** глубина архива канала, с */
  archiveDepthSec: number
}

export function timelineSegments({ progStart, progStop, posTs, liveTs, archiveDepthSec }: TimelineInput): TimelineSegments {
  const len = Math.max(1, progStop - progStart)
  const pct = (ts: number) => Math.min(100, Math.max(0, ((ts - progStart) / len) * 100))
  const archiveStart = liveTs - Math.max(0, archiveDepthSec) * 1000
  const seekLeft = pct(Math.max(progStart, archiveStart))
  const seekRight = pct(Math.min(progStop, liveTs))
  return {
    dot: pct(posTs),
    seekLeft,
    seekWidth: Math.max(0, seekRight - seekLeft),
    live: pct(liveTs),
  }
}

/** Та же геометрия по полям состояния плеера (программа, позиция, отставание, архив). */
export function timelineFor(
  prog: { start: number; stop: number },
  progPos: number,
  lagSec: number,
  archiveDepthSec: number,
): TimelineSegments {
  const posTs = prog.start + progPos * 1000
  return timelineSegments({
    progStart: prog.start,
    progStop: prog.stop,
    posTs,
    liveTs: posTs + lagSec * 1000,
    archiveDepthSec,
  })
}
