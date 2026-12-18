import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'zala-web.lastChannel'

async function loadPlayer() {
  vi.resetModules()
  return (await import('./player')).usePlayer
}

describe('usePlayer — запоминание последнего канала', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('обычный канал сохраняется и восстанавливается при старте', async () => {
    localStorage.setItem(KEY, 'channel-a')
    const usePlayer = await loadPlayer()

    expect(usePlayer.getState().currentChannelId).toBe('channel-a')

    usePlayer.getState().setChannel('channel-b')
    expect(localStorage.getItem(KEY)).toBe('channel-b')
  })

  it('канал для взрослых включается, но не запоминается', async () => {
    localStorage.setItem(KEY, 'normal')
    const usePlayer = await loadPlayer()

    usePlayer.getState().setChannel('adult', null, false)

    expect(usePlayer.getState().currentChannelId).toBe('adult')
    expect(localStorage.getItem(KEY)).toBe('normal')
  })

  it('после взрослого канала сохранённым остаётся предыдущий обычный', async () => {
    localStorage.setItem(KEY, 'first')
    const usePlayer = await loadPlayer()

    usePlayer.getState().setChannel('second')
    usePlayer.getState().setChannel('adult', null, false)
    usePlayer.getState().setChannel('adult-2', null, false)

    expect(localStorage.getItem(KEY)).toBe('second')
  })

  it('сброс канала очищает хранилище', async () => {
    localStorage.setItem(KEY, 'x')
    const usePlayer = await loadPlayer()

    usePlayer.getState().setChannel(null)

    expect(usePlayer.getState().currentChannelId).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('точка старта архива хранится отдельно и сбрасывается при смене канала', async () => {
    const usePlayer = await loadPlayer()

    usePlayer.getState().setChannel('ch', 1_700_000_000_000)
    expect(usePlayer.getState().timeshiftStart).toBe(1_700_000_000_000)

    usePlayer.getState().setTimeshift(null)
    expect(usePlayer.getState().timeshiftStart).toBeNull()

    usePlayer.getState().setTimeshift(42)
    usePlayer.getState().setChannel('other')
    expect(usePlayer.getState().timeshiftStart).toBeNull()
  })
})
