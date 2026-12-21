import { beforeEach, describe, expect, it } from 'vitest'
import { useFavorites } from './favorites'
import { resetStorage } from '../test/setup'

describe('useFavorites — избранные каналы', () => {
  beforeEach(() => {
    resetStorage()
    useFavorites.setState({ ids: [] })
  })

  it('add добавляет канал один раз и сохраняет в localStorage', () => {
    const s = useFavorites.getState()
    s.add('ch1')
    s.add('ch1')
    expect(useFavorites.getState().ids).toEqual(['ch1'])
    expect(localStorage.getItem('zala-web.favorites')).toBe(JSON.stringify(['ch1']))
  })

  it('remove убирает канал и не падает, если его нет', () => {
    const s = useFavorites.getState()
    s.add('ch1')
    s.add('ch2')
    s.remove('ch1')
    s.remove('missing')
    expect(useFavorites.getState().ids).toEqual(['ch2'])
  })

  it('toggle переключает канал', () => {
    const s = useFavorites.getState()
    s.toggle('ch3')
    expect(useFavorites.getState().has('ch3')).toBe(true)
    useFavorites.getState().toggle('ch3')
    expect(useFavorites.getState().has('ch3')).toBe(false)
  })
})
