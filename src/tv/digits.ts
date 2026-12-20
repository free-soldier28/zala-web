import type { Channel } from '../api'

/** Максимум цифр в номере канала (поддерживаем двух- и трёхзначные). */
export const MAX_CHANNEL_DIGITS = 3

/**
 * Добавить цифру к вводимому номеру. Если уже набрано 3 цифры, следующая
 * начинает новый номер. complete=true — номер можно применять сразу.
 */
export function appendChannelDigit(current: string, digit: string): { next: string; complete: boolean } {
  const base = current.length >= MAX_CHANNEL_DIGITS ? '' : current
  const next = base + digit
  return { next, complete: next.length >= MAX_CHANNEL_DIGITS }
}

/** Канал с введённым номером (взрослые каналы не ищем — они скрыты в ТВ-UI). */
export function findChannelByNumber<T extends Pick<Channel, 'number' | 'adult'>>(
  channels: T[],
  digits: string,
): T | undefined {
  if (!/^\d{1,3}$/.test(digits)) return undefined
  const number = Number(digits)
  if (!Number.isFinite(number)) return undefined
  return channels.find((c) => c.number === number && !c.adult)
}
