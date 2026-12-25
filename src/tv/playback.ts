/**
 * Запуск с выбранного момента: TV-страницы ставят и старт playback,
 * и точку перемотки одним вызовом.
 */
import { usePlayer } from '../store/player'
import { cycleIndex } from './nav'

/** Включить канал с момента startAt (мс): список → плеер. */
export function playChannelFrom(channelId: string, startAt: number | null, persist: boolean): void {
  const setChannel = usePlayer.getState().setChannel
  setChannel(channelId, startAt, persist)
}

/** Сменить точку старта у уже включённого канала. */
export function setTimeshiftFor(startAt: number | null): void {
  usePlayer.getState().setTimeshift(startAt)
}

/**
 * Канал на шаг по замкнутому списку (↑↓, channel_next/channel_prev).
 * undefined — переключать не на что: список пуст или в нём один канал.
 */
export function stepChannelIn<T extends { id: string }>(
  list: T[],
  currentId: string | null | undefined,
  delta: 1 | -1,
): T | undefined {
  if (list.length < 2) return undefined
  const idx = list.findIndex((c) => c.id === currentId)
  return list[cycleIndex(list.length, Math.max(0, idx), delta)]
}

/**
 * Включить канал из списка или по шагу ↑↓: всегда в прямой эфир (startAt=null),
 * а каналы для взрослых не запоминаются как последний канал.
 */
export function pickChannel(
  channel: { id: string; adult?: boolean },
  setChannel: (id: string, startAt: number | null, persist: boolean) => void,
): void {
  setChannel(channel.id, null, !channel.adult)
}
