import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Programme } from '../types'

/** Образец ответа ProgramGenre: имя обычно строка, но встречается и массив. */
const GENRES = {
  '@code': '0',
  row: [
    { ProgramGenre_ID: '203704074', ProgramGenre_name: 'Информация, Общество, Просвещение, Репортаж' },
    { ProgramGenre_ID: '70232852', ProgramGenre_name: ['Мультфильм'] },
  ],
}

/** Образец ответа EPG по форме реального (проверено на живом API 2026-12-18). */
function epgResponse(items: Array<Record<string, unknown>>) {
  return { code: 0, epg_list: items }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Подменяет сеть: ProgramGenre отдаёт словарь, EPG — переданный ответ. */
function stubApi(epgBody: unknown) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    if (url.includes('ProgramGenre/list')) return json(GENRES)
    if (url.includes('EPG/get_by_Chnnl')) return json(epgBody)
    return json({}, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function loadEpgModule() {
  vi.resetModules() // сбрасываем кэш жанров и рабочую локацию
  return import('./epg')
}

const channel = { id: '5001191' } as never
const date = new Date(2026, 11, 18)
const dayStart = new Date(2026, 11, 18).getTime()

describe('fetchOttEpg — разбор полей программы', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('читает название, рейтинг, жанр, описание и постер из реальных полей', async () => {
    stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 3600),
      fdate: String(dayStart / 1000 + 7200),
      c_id: '5001191',
      id: '314565227',
      name: 'Д/с "На контроле Президента" (12+)',
      discr: 'EPG',
      desc: 'Цикл программ о выполнении поручений Президента.',
      clogo: 'xls_imp_stv_epggenid_f783d510-03a7-49b.jpg',
      al: '52653',
      alSort: '4',
      genre: '203704074',
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)

    expect(day?.programmes).toHaveLength(1)
    const p = day!.programmes[0] as Programme
    expect(p.title).toBe('Д/с "На контроле Президента"')
    expect(p.ageRating).toBe(12)
    expect(p.genre).toBe('Информация, Общество, Просвещение, Репортаж')
    expect(p.description).toBe('Цикл программ о выполнении поручений Президента.')
    expect(p.imageUrl).toBe('https://fe.svc.ott.zala.by/images/xls_imp_stv_epggenid_f783d510-03a7-49b.jpg')
    expect(p.start).toBe(dayStart + 3600_000)
    expect(p.stop).toBe(dayStart + 7200_000)
  })

  it('не путает маркер discr с описанием', async () => {
    stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 60),
      fdate: String(dayStart / 1000 + 3600),
      name: 'Новости',
      discr: 'EPG',
      genre: 'unknown-id',
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    expect(p.description).toBeUndefined()
    expect(p.ageRating).toBeUndefined()
    // неизвестный id жанра не должен попадать на экран
    expect(p.genre).toBe('Общие')
  })

  it('переживает поля-массивы вместо строк и жанр-массив в справочнике', async () => {
    stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 60),
      fdate: String(dayStart / 1000 + 3600),
      name: 'Мультик',
      desc: ['Первая строка', 'Вторая строка'],
      genre: '70232852',
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    expect(p.description).toBe('Первая строка, Вторая строка')
    expect(p.genre).toBe('Мультфильм')
  })

  it('отбрасывает передачи, закончившиеся до начала дня, и сортирует по времени', async () => {
    const sec = dayStart / 1000
    stubApi(epgResponse([
      { sdate: String(sec + 3 * 3600), fdate: String(sec + 4 * 3600), name: 'Вечер' },
      { sdate: String(sec - 2 * 3600), fdate: String(sec - 3600), name: 'Ночь вчера' },
      { sdate: String(sec + 3600), fdate: String(sec + 2 * 3600), name: 'Утро' },
    ]))

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)

    expect(day?.programmes.map((p) => p.title)).toEqual(['Утро', 'Вечер'])
  })

  it('возвращает null, когда программа не отдаётся', async () => {
    stubApi(epgResponse([]))
    const { fetchOttEpg } = await loadEpgModule()

    expect(await fetchOttEpg(channel, date)).toBeNull()
  })

  it('просит программу и справочник жанров на языке интерфейса', async () => {
    localStorage.setItem('zala-web.lang', 'be')
    const fetchMock = stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 60),
      fdate: String(dayStart / 1000 + 600),
      name: 'Навіны',
      genre: 'unknown-id',
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls.find((u) => u.includes('EPG/get_by_Chnnl'))).toContain('lang=BEL')
    expect(urls.find((u) => u.includes('ProgramGenre/list'))).toContain('lang=BEL')
    // заглушка неизвестного жанра — тоже на языке интерфейса
    expect(p.genre).toBe('Агульныя')
  })

  it('отдаёт программу, даже если справочник жанров недоступен', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('ProgramGenre/list')) return json({}, 500)
      return json(epgResponse([{ sdate: String(dayStart / 1000 + 60), fdate: String(dayStart / 1000 + 600), name: 'Без жанра', genre: '1' }]))
    }))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    expect(p.title).toBe('Без жанра')
    expect(p.genre).toBe('Общие')
  })
})
