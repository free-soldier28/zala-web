import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cacheRead, cacheWrite } from '../cache'
import { useLang } from '../../i18n'

const ROWS = {
  row: [
    { ProgramGenre_ID: '1', ProgramGenre_name: ' Кино ' },
    { ProgramGenre_ID: '2', ProgramGenre_name: ['Мультфильм', 'Детский'] },
    { ProgramGenre_ID: '3', ProgramGenre_name: '', ProgramGenre_externalId: 'external-3' },
    { ProgramGenre_ID: '4', ProgramGenre_name: '   ', ProgramGenre_externalId: ' external-4 ' },
    { ProgramGenre_ID: '5', ProgramGenre_name: 42, ProgramGenre_externalId: 'external-5' },
    { ProgramGenre_ID: '', ProgramGenre_name: 'Без id' },
    { ProgramGenre_ID: '6', ProgramGenre_name: '' },
    { ProgramGenre_ID: '7', ProgramGenre_name: null, ProgramGenre_externalId: null },
    null,
  ],
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function loadGenres() {
  vi.resetModules()
  const [genres, i18n] = await Promise.all([import('./genres'), import('../../i18n')])
  return { ...genres, useLang: i18n.useLang }
}

describe('fetchProgramGenres', () => {
  beforeEach(() => {
    localStorage.clear()
    useLang.getState().setLang('ru')
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useLang.getState().setLang('ru')
  })

  it('загружает справочник, разбирает строки и кэширует в localStorage', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => json(ROWS))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    const map = await fetchProgramGenres()

    expect([...map.entries()]).toEqual([
      ['1', 'Кино'],
      ['2', 'Мультфильм, Детский'],
      ['3', 'external-3'],
      ['4', 'external-4'],
      ['5', 'external-5'],
    ])
    expect(String(fetchMock.mock.calls[0][0])).toContain('lang=RUS')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit' })
    expect(cacheRead<[string, string][]>('genres.v1:ru', Infinity)).toEqual([...map.entries()])
  })

  it('повторный вызов на том же языке не ходит в сеть', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request) => json(ROWS))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    const p1 = fetchProgramGenres()
    const p2 = fetchProgramGenres()
    expect(p1).toBe(p2)
    await p1
    await fetchProgramGenres()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('читает свежий кэш из localStorage без сети', async () => {
    cacheWrite('genres.v1:ru', [['10', 'Кино'], ['20', 'Спорт']])
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    const map = await fetchProgramGenres()

    expect([...map.entries()]).toEqual([['10', 'Кино'], ['20', 'Спорт']])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('для русского переносит старый кэш без языкового суффикса', async () => {
    cacheWrite('genres.v1', [['1', 'Старый']])
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    const map = await fetchProgramGenres()

    expect([...map.entries()]).toEqual([['1', 'Старый']])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(cacheRead('genres.v1:ru', Infinity)).toEqual([['1', 'Старый']])
    expect(cacheRead('genres.v1', Infinity)).toBeUndefined()
  })

  it('для других языков старый кэш не используется', async () => {
    cacheWrite('genres.v1', [['1', 'Старый']])
    const fetchMock = vi.fn(async (_input: string | URL | Request) => json({ row: [{ ProgramGenre_ID: '2', ProgramGenre_name: 'New' }] }))
    vi.stubGlobal('fetch', fetchMock)
    useLang.getState().setLang('en')

    const { fetchProgramGenres } = await loadGenres()
    const map = await fetchProgramGenres()

    expect([...map.entries()]).toEqual([['2', 'New']])
    expect(String(fetchMock.mock.calls[0][0])).toContain('lang=ENG')
    expect(cacheRead('genres.v1:en', Infinity)).toEqual([['2', 'New']])
  })

  it('меняет язык и загружает отдельный справочник', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('lang=ENG')) return json({ row: [{ ProgramGenre_ID: '2', ProgramGenre_name: 'News' }] })
      return json({ row: [{ ProgramGenre_ID: '1', ProgramGenre_name: 'Новости' }] })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres, useLang: modLang } = await loadGenres()
    expect([...(await fetchProgramGenres()).entries()]).toEqual([['1', 'Новости']])

    modLang.getState().setLang('en')
    expect([...(await fetchProgramGenres()).entries()]).toEqual([['2', 'News']])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('отклоняет промис при ошибке HTTP и не кэширует ошибку', async () => {
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls++
      return calls === 1 ? json({}, 500) : json(ROWS)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    await expect(fetchProgramGenres()).rejects.toThrow('ProgramGenre 500')
    expect(cacheRead('genres.v1:ru', Infinity)).toBeUndefined()

    const map = await fetchProgramGenres()
    expect(map.get('1')).toBe('Кино')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('пробрасывает сетевую ошибку и не кэширует её', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('offline') })
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    await expect(fetchProgramGenres()).rejects.toThrow('offline')
    await expect(fetchProgramGenres()).rejects.toThrow('offline')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('пустой или некорректный ответ не кэшируется в localStorage и не падает', async () => {
    const fetchMock = vi.fn(async () => json({ row: 'nope' }))
    vi.stubGlobal('fetch', fetchMock)

    const { fetchProgramGenres } = await loadGenres()
    expect((await fetchProgramGenres()).size).toBe(0)
    expect(cacheRead('genres.v1:ru', Infinity)).toBeUndefined()
    // пустая карта держится в памяти, повторно сеть не дёргаем
    expect((await fetchProgramGenres()).size).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('null в ответе не ломает разбор', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(null)))
    const { fetchProgramGenres } = await loadGenres()
    expect((await fetchProgramGenres()).size).toBe(0)
  })
})
