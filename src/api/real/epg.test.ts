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

describe('epgDayKey', () => {
  it('форматирует дату как ГГГГММДД с ведущими нулями', async () => {
    const { epgDayKey } = await loadEpgModule()
    expect(epgDayKey(new Date(2026, 0, 5))).toBe('20260105')
    expect(epgDayKey(new Date(2026, 10, 25))).toBe('20261125')
  })
})

describe('fetchOttEpg — разбор краевых полей', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('отбрасывает записи без названия, с нулевыми или перевёрнутыми временами', async () => {
    const sec = dayStart / 1000
    stubApi(epgResponse([
      { sdate: String(sec + 60), fdate: String(sec + 600) },
      { name: '   ', sdate: String(sec + 60), fdate: String(sec + 600) },
      { name: 'Без начала', fdate: String(sec + 600) },
      { name: 'Не число', sdate: 'abc', fdate: String(sec + 600) },
      { name: 'Отрицательное', sdate: '-5', fdate: String(sec + 600) },
      { name: 'Ноль конца', sdate: String(sec + 60), fdate: '0' },
      { name: 'Конец раньше', sdate: String(sec + 600), fdate: String(sec + 300) },
      { name: 'Конец равен началу', sdate: String(sec + 600), fdate: String(sec + 600) },
      { name: 'Нормальная', sdate: String(sec + 60), fdate: String(sec + 600) },
    ]))

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)

    expect(day?.programmes.map((p) => p.title)).toEqual(['Нормальная'])
  })

  it('собирает id из eid или из канала и времени, если id не пришёл', async () => {
    const sec = dayStart / 1000
    stubApi(epgResponse([
      { eid: 'eid-1', name: 'Через eid', sdate: String(sec + 60), fdate: String(sec + 600) },
      { name: 'Без id', sdate: String(sec + 600), fdate: String(sec + 1200) },
    ]))

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)

    expect(day?.programmes[0].id).toBe('eid-1')
    expect(day?.programmes[1].id).toBe(`5001191-${dayStart + 600_000}`)
  })

  it('разбирает массивы в названии, описании и жанре, вложенные массивы тоже', async () => {
    stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 60),
      fdate: String(dayStart / 1000 + 600),
      name: ['Часть 1', '', ['Часть 2']],
      desc: [['Строка 1', ''], 'Строка 2'],
      genre: ['203704074', '70232852'],
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    expect(p.title).toBe('Часть 1, Часть 2')
    expect(p.description).toBe('Строка 1, Строка 2')
    expect(p.genre).toBe('Общие')
  })

  it('пустое описание становится undefined, а абсолютный постер не переписывается', async () => {
    stubApi(epgResponse([{
      sdate: String(dayStart / 1000 + 60),
      fdate: String(dayStart / 1000 + 600),
      name: 'Передача',
      desc: ['', ['']],
      clogo: 'https://cdn.example/poster.jpg',
    }]))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]

    expect(p.description).toBeUndefined()
    expect(p.imageUrl).toBe('https://cdn.example/poster.jpg')
  })

  it('постер с ведущим слешем приклеивается к origin, пустой — не задаётся', async () => {
    stubApi(epgResponse([
      {
        sdate: String(dayStart / 1000 + 60),
        fdate: String(dayStart / 1000 + 600),
        name: 'С постером',
        clogo: '  /images/a.jpg  ',
      },
      {
        sdate: String(dayStart / 1000 + 600),
        fdate: String(dayStart / 1000 + 1200),
        name: 'Без постера',
        clogo: '   ',
      },
    ]))

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)

    // leading slashes удаляются, поэтому images/ остаётся частью имени
    expect(day?.programmes[0].imageUrl).toBe('https://fe.svc.ott.zala.by/images/images/a.jpg')
    expect(day?.programmes[1].imageUrl).toBeUndefined()
  })

  it('распознаёт рейтинг в конце названия и не трогает название без него', async () => {
    const sec = dayStart / 1000
    stubApi(epgResponse([
      { name: 'Программа (6+)', sdate: String(sec + 60), fdate: String(sec + 600) },
      { name: 'Программа 16+', sdate: String(sec + 600), fdate: String(sec + 1200) },
    ]))

    const { fetchOttEpg } = await loadEpgModule()
    const [a, b] = (await fetchOttEpg(channel, date))!.programmes

    expect(a).toMatchObject({ title: 'Программа', ageRating: 6 })
    expect(b.title).toBe('Программа 16+')
    expect(b.ageRating).toBeUndefined()
  })
})

describe('fetchOttEpg — перебор локаций и рабочая локация', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  const sec = dayStart / 1000
  const oneItem = {
    sdate: String(sec + 60),
    fdate: String(sec + 600),
    name: 'Найдено',
  }

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }

  /** Отвечает по локациям: карта loc → ответ (или ошибка). */
  function stubByLoc(handlers: Record<string, () => Response | Promise<Response>>) {
    const locs: string[] = []
    const fetchMock = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
      const url = String(input)
      if (url.includes('ProgramGenre/list')) return json(GENRES)
      const loc = /locationId=([^&]+)/.exec(url)?.[1] ?? ''
      locs.push(loc)
      const handler = handlers[loc]
      if (handler) return handler()
      return json(epgResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    return { fetchMock, locs }
  }

  it('пробует следующую локацию при ошибке HTTP, пустом ответе или исключении', async () => {
    stubByLoc({
      '1111': () => json({}, 500),
      '10000081': () => json(epgResponse([oneItem])),
    })

    const { fetchOttEpg } = await loadEpgModule()
    const day = await fetchOttEpg(channel, date)
    expect(day?.programmes[0].title).toBe('Найдено')
  })

  it('пробует следующую локацию, если первая упала сетью', async () => {
    stubByLoc({
      '1111': () => { throw new Error('offline') },
      '10000081': () => json(epgResponse([oneItem])),
    })

    const { fetchOttEpg } = await loadEpgModule()
    expect((await fetchOttEpg(channel, date))?.programmes[0].title).toBe('Найдено')
  })

  it('пробует следующую локацию, если epg_list не массив или пуст', async () => {
    stubByLoc({
      '1111': () => json({ code: 0, epg_list: 'oops' }),
      '10000081': () => json(epgResponse([oneItem])),
    })

    const { fetchOttEpg } = await loadEpgModule()
    expect(await fetchOttEpg(channel, date)).not.toBeNull()
  })

  it('возвращает null, если ни одна локация не дала программу', async () => {
    stubByLoc({
      '1111': () => json({}, 503),
      '10000081': () => json(epgResponse([])),
    })

    const { fetchOttEpg } = await loadEpgModule()
    expect(await fetchOttEpg(channel, date)).toBeNull()
  })

  it('запоминает рабочую локацию и в следующий раз начинает с неё', async () => {
    const { locs } = stubByLoc({ '10000081': () => json(epgResponse([oneItem])) })

    const { fetchOttEpg } = await loadEpgModule()
    await fetchOttEpg(channel, date)
    expect(locs).toEqual(['1111', '10000081'])

    locs.length = 0
    await fetchOttEpg(channel, date)
    expect(locs).toEqual(['10000081'])
  })

  it('переживает недоступность справочника жанров по сети', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('ProgramGenre/list')) throw new Error('genres offline')
      if (url.includes('EPG/get_by_Chnnl')) return json(epgResponse([oneItem]))
      return json({}, 404)
    }))

    const { fetchOttEpg } = await loadEpgModule()
    const p = (await fetchOttEpg(channel, date))!.programmes[0]
    expect(p.title).toBe('Найдено')
    expect(p.genre).toBe('Общие')
  })

  it('передаёт signal и учитывает lang в запросе EPG', async () => {
    const controller = new AbortController()
    localStorage.setItem('zala-web.lang', 'en')
    const { fetchMock } = stubByLoc({ '1111': () => json(epgResponse([oneItem])) })

    const { fetchOttEpg } = await loadEpgModule()
    await fetchOttEpg(channel, date, controller.signal)

    const epgCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('EPG/get_by_Chnnl'))
    expect(epgCall?.[1]).toMatchObject({ signal: controller.signal, credentials: 'omit' })
    expect(String(epgCall?.[0])).toContain('lang=ENG')
  })
})
