/**
 * Запуск с выбранного момента: TV-страницы ставят и старт playback,
 * и точку перемотки одним вызовом.
 */
import { usePlayer } from '../store/player'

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
 * Включить канал из списка или по шагу ↑↓: всегда в прямой эфир (startAt=null),
 * а каналы для взрослых не запоминаются как последний канал.
 */
export function pickChannel(
  channel: { id: string; adult?: boolean },
  setChannel: (id: string, startAt: number | null, persist: boolean) => void,
): void {
  setChannel(channel.id, null, !channel.adult)
}
