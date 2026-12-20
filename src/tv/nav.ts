/**
 * Чистая логика навигации пульта — вынесена из компонентов, чтобы покрывать
 * тестами: компонент рисует, а здесь решается, какой элемент выбран.
 */

/** Шаг по замкнутому списку: 5 элементов, шаг от последнего → первый. */
export function cycleIndex(len: number, index: number, delta: number): number {
  if (len <= 0) return 0
  return (((index + delta) % len) + len) % len
}

/** Отставание от эфира коротко: −1:23:45 или −4:05 (для плашки архива). */
export function fmtHms(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

export type ArrowDir = -1 | 1

export interface ArrowContext {
  /** открытая панель; 'none' — чистый экран видео */
  panel: 'none' | 'controls' | 'channels' | 'programme' | 'menu'
  /** пробует обработать стрелку внутри открытой панели */
  handlePanel(rawKey: 'ArrowUp' | 'ArrowDown'): boolean
  stepChannel(dir: ArrowDir): void
  closePanel(): void
  showInfo(): void
}

/**
 * Один шаг ↑↓ (в том числе автоповтора удержания) с учётом открытой панели:
 * - на чистом видео — переключение канала;
 * - в панели — сначала отдаём стрелку панели (список/меню);
 * - если панель стрелку не взяла (например, панель OK) — переключаем канал
 *   и закрываем панель, как при одиночном нажатии.
 */
export function dispatchArrow(dir: ArrowDir, ctx: ArrowContext): void {
  if (ctx.panel === 'none') {
    ctx.stepChannel(dir)
    return
  }
  const rawKey = dir < 0 ? 'ArrowUp' : 'ArrowDown'
  if (ctx.handlePanel(rawKey)) return
  ctx.stepChannel(dir)
  ctx.closePanel()
  ctx.showInfo()
}
