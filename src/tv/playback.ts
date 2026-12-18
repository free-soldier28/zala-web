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
