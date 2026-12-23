import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cacheAge, cacheDrop, cacheMigrate, cacheRead, cacheWrite, setCacheEvictor } from './cache'

const NS = 'zala-web.cache.'

describe('cache — запись и чтение', () => {
  beforeEach(() => localStorage.clear())

  it('читает записанное и удаляет по ключу', () => {
    cacheWrite('k', { a: 1 })
    expect(cacheRead<{ a: number }>('k', 1000)).toEqual({ a: 1 })

    cacheDrop('k')
    expect(cacheRead('k', 1000)).toBeUndefined()
  })

  it('не отдаёт просроченную запись', () => {
    localStorage.setItem(NS + 'old', JSON.stringify({ at: Date.now() - 5000, v: 'x' }))
    expect(cacheRead('old', 1000)).toBeUndefined()
    // а бессрочную — отдаёт
    localStorage.setItem(NS + 'any', JSON.stringify({ at: Date.now() - 5000, v: 'y' }))
    expect(cacheRead('any', Infinity)).toBe('y')
  })

  it('переживает битый JSON и недоступное хранилище', () => {
    localStorage.setItem(NS + 'broken', '{not json')
    expect(cacheRead('broken', Infinity)).toBeUndefined()
    expect(cacheAge('broken')).toBe(Infinity)

    const original = window.localStorage
    Object.defineProperty(window, 'localStorage', {
      get() { throw new Error('blocked') },
      configurable: true,
    })
    expect(cacheRead('any', Infinity)).toBeUndefined()
    expect(cacheAge('any')).toBe(Infinity)
    expect(cacheMigrate('old', 'new')).toBe(false)
    expect(() => cacheDrop('any')).not.toThrow()
    Object.defineProperty(window, 'localStorage', { value: original, configurable: true, writable: true })
  })

  it('cacheMigrate возвращает false при ошибке записи/удаления', () => {
    localStorage.setItem(NS + 'old', JSON.stringify({ at: 1, v: 'x' }))
    const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
    expect(cacheMigrate('old', 'new')).toBe(false)
    spy.mockRestore()
  })
})

describe('cacheMigrate — переименование ключа', () => {
  beforeEach(() => localStorage.clear())

  it('переносит запись, сохраняя время записи', () => {
    const at = Date.now() - 30_000
    localStorage.setItem(NS + 'old', JSON.stringify({ at, v: [1, 2] }))

    expect(cacheMigrate('old', 'new')).toBe(true)
    expect(cacheRead<number[]>('new', Infinity)).toEqual([1, 2])
    expect(Math.abs(cacheAge('new') - 30_000)).toBeLessThan(1000)
    expect(localStorage.getItem(NS + 'old')).toBeNull()
  })

  it('оставляет более новую запись, если под новым ключом уже что-то есть', () => {
    localStorage.setItem(NS + 'old', JSON.stringify({ at: 1, v: 'старая' }))
    localStorage.setItem(NS + 'new', JSON.stringify({ at: 2, v: 'новая' }))

    expect(cacheMigrate('old', 'new')).toBe(true)
    expect(cacheRead('new', Infinity)).toBe('новая')
    expect(localStorage.getItem(NS + 'old')).toBeNull()
  })

  it('ничего не делает, если старой записи нет', () => {
    expect(cacheMigrate('old', 'new')).toBe(false)
    expect(localStorage.getItem(NS + 'new')).toBeNull()
  })
})

describe('cacheWrite — нехватка места', () => {
  const real = window.localStorage

  /** Хранилище, которое отказывает одной конкретной записи, пока его не «освободят». */
  function fillUp(blockedKey: string): () => void {
    let full = true
    const limited = Object.create(real) as Storage
    limited.setItem = (key: string, value: string) => {
      if (full && key === NS + blockedKey) throw new Error('QuotaExceededError')
      real.setItem(key, value)
    }
    window.localStorage = limited
    return () => { full = false }
  }

  beforeEach(() => localStorage.clear())

  afterEach(() => {
    setCacheEvictor(null)
    window.localStorage = real
  })

  it('освобождает место и записывает повторно', () => {
    cacheWrite('victim', 'старое')
    const release = fillUp('fresh')
    setCacheEvictor(() => { cacheDrop('victim'); release(); return true })

    cacheWrite('fresh', 'новое')

    expect(real.getItem(NS + 'fresh')).not.toBeNull()
    expect(real.getItem(NS + 'victim')).toBeNull()
  })

  it('не падает, если освобождать нечего', () => {
    fillUp('fresh')
    setCacheEvictor(() => false)

    expect(() => cacheWrite('fresh', 'новое')).not.toThrow()
    expect(real.getItem(NS + 'fresh')).toBeNull()
  })
})
