/**
 * Нормализация клавиш: пульт телевизора для страницы — это клавиатура.
 * Стрелки и OK приходят как keydown с обычными `key`; часть браузеров
 * телевизоров вместо `key` присылает только числовой `keyCode`.
 */

/** Нажатие в том виде, в каком его отдаёт браузер. */
export interface KeyLike {
  key?: string | null
  keyCode?: number | null
  repeat?: boolean
}

/** Клавиша пульта после нормализации. */
export type TvKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  /** центральная кнопка пульта */
  | 'ok'
  /** «назад» / Exit */
  | 'back'
  | 'play'
  | 'pause'
  | 'playpause'
  | 'rewind'
  | 'forward'
  | 'menu'

const BY_NAME: Record<string, TvKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'ok',
  Escape: 'back',
  Esc: 'back',
  GoBack: 'back',
  BrowserBack: 'back',
  Back: 'back',
  MediaPlayPause: 'playpause',
  MediaPlay: 'play',
  MediaPause: 'pause',
  MediaRewind: 'rewind',
  MediaFastForward: 'forward',
  Menu: 'menu',
  ContextMenu: 'menu',
}

/** Браузеры телевизоров, отдающие вместо `key` только код кнопки пульта. */
const BY_CODE: Record<number, TvKey> = {
  13: 'ok', // Enter
  23: 'ok', // Android: DPAD_CENTER — кнопка OK
  27: 'back', // Escape
  166: 'back', // BrowserBack
  461: 'back', // LG webOS
  10009: 'back', // Samsung Tizen
  10182: 'back', // Samsung Tizen (старые прошивки)
  179: 'playpause',
  415: 'play',
  19: 'pause',
  417: 'forward',
  412: 'rewind',
  82: 'menu',
  93: 'menu',
}

/** Какая кнопка пульта нажата; null — клавиша к пульту отношения не имеет. */
export function tvKey(e: KeyLike): TvKey | null {
  // пробел не обрезаем: он и есть имя клавиши
  if (e.key === ' ' || e.key === 'Spacebar') return 'playpause'
  const name = (e.key ?? '').trim()
  const byName = BY_NAME[name]
  if (byName) return byName

  // по коду ищем, только если имя клавиши браузер не сообщил или это
  // фирменный код платформы: иначе, например, буква R (код 82) станет «меню»
  const code = e.keyCode ?? -1
  const unnamed = name === '' || name === 'Unidentified'
  if (!unnamed && code < 256) return null
  return BY_CODE[code] ?? null
}

/**
 * Клавиша для обработки нажатия с учётом автоповтора.
 *
 * Удержание ↑↓ на пульте присылает поток keydown с repeat=true; канал
 * переключается асинхронно, и очередь повторов продолжает щёлкать уже после
 * отпускания кнопки. Поэтому автоповтор ↑↓ игнорируем — одно нажатие = один
 * шаг. Для ←→ повтор оставляем: там он нужен для перемотки.
 */
export function tvKeyPress(e: KeyLike): TvKey | null {
  const key = tvKey(e)
  if (!key) return null
  if (e.repeat && (key === 'up' || key === 'down')) return null
  return key
}
