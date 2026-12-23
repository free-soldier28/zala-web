import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePlayer } from '../store/player'
import { pickChannel, playChannelFrom, setTimeshiftFor } from './playback'

describe('pickChannel — выбор канала из списка и шагом ↑↓', () => {
  beforeEach(() => {
    usePlayer.setState({ currentChannelId: null, timeshiftStart: null })
  })
  it('обычный канал включается в прямом эфире и запоминается', () => {
    const setChannel = vi.fn()
    pickChannel({ id: 'ch-1', adult: false }, setChannel)
    expect(setChannel).toHaveBeenCalledWith('ch-1', null, true)
  })

  it('канал для взрослых включается, но не запоминается последним', () => {
    const setChannel = vi.fn()
    pickChannel({ id: 'adult-1', adult: true }, setChannel)
    expect(setChannel).toHaveBeenCalledWith('adult-1', null, false)
  })

  it('канал без флага adult считается обычным', () => {
    const setChannel = vi.fn()
    pickChannel({ id: 'ch-2' }, setChannel)
    expect(setChannel).toHaveBeenCalledWith('ch-2', null, true)
  })

  it('playChannelFrom и setTimeshiftFor обновляют состояние плеера', () => {
    playChannelFrom('ch-3', 12345, true)
    expect(usePlayer.getState().currentChannelId).toBe('ch-3')
    expect(usePlayer.getState().timeshiftStart).toBe(12345)
    playChannelFrom('adult-2', null, false)
    expect(usePlayer.getState().currentChannelId).toBe('adult-2')
    expect(usePlayer.getState().timeshiftStart).toBeNull()
    setTimeshiftFor(999)
    expect(usePlayer.getState().timeshiftStart).toBe(999)
    setTimeshiftFor(null)
    expect(usePlayer.getState().timeshiftStart).toBeNull()
  })
})
