import { describe, expect, it, vi } from 'vitest'
import { pickChannel } from './playback'

describe('pickChannel — выбор канала из списка и шагом ↑↓', () => {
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
})
