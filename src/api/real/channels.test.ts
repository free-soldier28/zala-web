import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchChannelSubjects,
  fetchOttChannels,
  mapOttChannel,
  OTT,
  ottLogoUrl,
  resetOttChannelsCache,
  type OttChannel,
} from './channels'
import { useLang } from '../../i18n'

function ott(overrides: Partial<OttChannel> = {}): OttChannel {
  return {
    bcid: '5001191',
    bcname: 'Беларусь 1',
    num: '1',
    logo: 'logo.png',
    ottURL: 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8',
    isOttEncrypted: '0',
    isErotic: '0',
    subjects: ['10', '20'],
    ...overrides,
  }
}

const subjectNames = new Map([
  ['10', 'Общедоступный пакет'],
  ['20', 'HD'],
  ['30', 'Для взрослых'],
])

describe('mapOttChannel', () => {
  it('превращает запись OTT в канал приложения', () => {
    const ch = mapOttChannel(ott(), 0, subjectNames)

    expect(ch).toMatchObject({
      id: '5001191',
      name: 'Беларусь 1',
      number: 1,
      category: 'Общедоступный пакет',
      subjects: ['Общедоступный пакет', 'HD'],
      hd: true,
      source: 'real',
      streamUrl: 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8',
      logoUrl: 'https://fe.svc.ott.zala.by/images/logo.png',
      adult: false,
    })
  })

  it('признак «для взрослых» берётся только из флага isErotic', () => {
    expect(mapOttChannel(ott({ isErotic: '1' }), 0, subjectNames)?.adult).toBe(true)
    expect(mapOttChannel(ott({ isErotic: 1 }), 0, subjectNames)?.adult).toBe(true)
    expect(mapOttChannel(ott({ isErotic: '0' }), 0, subjectNames)?.adult).toBe(false)
    // одной категории «Для взрослых» без флага недостаточно
    expect(mapOttChannel(ott({ isErotic: '0', subjects: ['30'] }), 0, subjectNames)?.adult).toBe(false)
  })

  it('пропускает зашифрованные каналы и каналы без HLS', () => {
    expect(mapOttChannel(ott({ isOttEncrypted: '1' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ ottURL: 'https://example.com/stream.mp4' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ ottURL: undefined }), 0, subjectNames)).toBeNull()
  })

  it('пропускает канал без названия', () => {
    expect(mapOttChannel(ott({ bcname: '   ' }), 0, subjectNames)).toBeNull()
  })

  it('http-поток повышается до https', () => {
    const ch = mapOttChannel(ott({ ottURL: 'http://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8' }), 0, subjectNames)
    expect(ch?.streamUrl).toBe('https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8')
  })
})

describe('mapOttChannel — язык интерфейса', () => {
  afterEach(() => { useLang.getState().setLang('ru') })

  it('каналу без категорий даётся нейтральная подпись на языке интерфейса', () => {
    const noSubjects = new Map<string, string>()

    useLang.getState().setLang('ru')
    expect(mapOttChannel(ott({ subjects: [] }), 0, noSubjects)?.category).toBe('Общие')

    useLang.getState().setLang('en')
    expect(mapOttChannel(ott({ subjects: [] }), 0, noSubjects)?.category).toBe('General')
  })
})

describe('ottLogoUrl', () => {
  it('возвращает undefined для пустого или некорректного логотипа', () => {
    expect(ottLogoUrl()).toBeUndefined()
    expect(ottLogoUrl('')).toBeUndefined()
    expect(ottLogoUrl('   ')).toBeUndefined()
    expect(ottLogoUrl(123 as unknown as string)).toBeUndefined()
  })

  it('оставляет абсолютные ссылки и строит путь для имени файла', () => {
    expect(ottLogoUrl('https://cdn.example/logo.png')).toBe('https://cdn.example/logo.png')
    expect(ottLogoUrl('http://cdn.example/logo.png')).toBe('http://cdn.example/logo.png')
    expect(ottLogoUrl('logo.png')).toBe(`${OTT}/images/logo.png`)
    expect(ottLogoUrl('/images/logo.png')).toBe(`${OTT}/images/images/logo.png`)
    expect(ottLogoUrl('///logo.png')).toBe(`${OTT}/images/logo.png`)
  })
})

describe('mapOttChannel — дополнительные поля и фолбэки', () => {
  it('берёт smlOttURL, если основного URL нет, и массив как первый элемент', () => {
    const fallback = mapOttChannel(
      ott({ ottURL: undefined, smlOttURL: 'https://example.com/sml.m3u8' }),
      0,
      subjectNames,
    )
    expect(fallback?.streamUrl).toBe('https://example.com/sml.m3u8')

    const first = mapOttChannel(
      ott({ ottURL: ['https://example.com/1.m3u8', 'https://example.com/2.m3u8'] }),
      0,
      subjectNames,
    )
    expect(first?.streamUrl).toBe('https://example.com/1.m3u8')
  })

  it('пустой массив URL и не-HLS smlOttURL отбрасываются', () => {
    expect(mapOttChannel(ott({ ottURL: [], smlOttURL: 'https://example.com/a.m3u8' }), 0, subjectNames)?.streamUrl)
      .toBe('https://example.com/a.m3u8')
    expect(mapOttChannel(ott({ ottURL: [], smlOttURL: 'https://example.com/a.mp4' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ ottURL: '', smlOttURL: undefined }), 0, subjectNames)).toBeNull()
  })

  it('учитывает is_crypted, если isOttEncrypted не задан', () => {
    expect(mapOttChannel(ott({ isOttEncrypted: undefined, is_crypted: '1' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ isOttEncrypted: undefined, is_crypted: '0' }), 0, subjectNames)?.id).toBe('5001191')
    expect(mapOttChannel(ott({ isOttEncrypted: undefined, is_crypted: undefined }), 0, subjectNames)?.id).toBe('5001191')
  })

  it('подставляет id и номер по позиции, если в API их нет', () => {
    const ch = mapOttChannel(ott({ bcid: '', num: '' }), 4, subjectNames)
    expect(ch?.id).toBe('ott-4')
    expect(ch?.number).toBe(5)

    expect(mapOttChannel(ott({ num: 0 }), 2, subjectNames)?.number).toBe(3)
    expect(mapOttChannel(ott({ num: '17' }), 2, subjectNames)?.number).toBe(17)
  })

  it('понимает отсутствующие или неизвестные subjects и вычисляет HD разными способами', () => {
    const noSubjects = mapOttChannel(ott({ subjects: undefined }), 0, subjectNames)
    expect(noSubjects?.subjects).toEqual([])
    expect(noSubjects?.category).toBe('Общие')

    const unknown = mapOttChannel(ott({ subjects: ['999'] }), 0, subjectNames)
    expect(unknown?.subjects).toEqual([])
    expect(unknown?.category).toBe('Общие')

    const onlyHd = mapOttChannel(ott({ subjects: ['20'] }), 0, subjectNames)
    expect(onlyHd?.category).toBe('Общие')
    expect(onlyHd?.hd).toBe(true)

    const hdFlag = mapOttChannel(ott({ subjects: [], isHD: '1' }), 0, subjectNames)
    expect(hdFlag?.hd).toBe(true)

    const hdByUhdName = mapOttChannel(ott({ subjects: [], bcname: 'Канал UHD' }), 0, subjectNames)
    expect(hdByUhdName?.hd).toBe(true)

    const hdBy4kName = mapOttChannel(ott({ subjects: [], bcname: 'Канал 4K' }), 0, subjectNames)
    expect(hdBy4kName?.hd).toBe(true)

    const sd = mapOttChannel(ott({ subjects: [], bcname: 'Обычный канал' }), 0, subjectNames)
    expect(sd?.hd).toBe(false)
  })

  it('без справочника категорий и без логотипа не падает', () => {
    const ch = mapOttChannel(ott({ subjects: ['10'], logo: undefined }), 0)
    expect(ch?.category).toBe('Общие')
    expect(ch?.logoUrl).toBeUndefined()
  })
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const SUBJECTS = {
  row: [
    { ChannelSubject_ID: '20', ChannelSubject_name: ' HD ', ChannelSubject_sortOrder: 2 },
    { ChannelSubject_ID: '10', ChannelSubject_name: 'Общедоступный пакет', ChannelSubject_sortOrder: 1 },
    { ChannelSubject_ID: '', ChannelSubject_name: 'Без id' },
    { ChannelSubject_ID: '30', ChannelSubject_name: '   ' },
    { ChannelSubject_ID: '40', ChannelSubject_name: 'Без сортировки' },
  ],
}

describe('fetchChannelSubjects', () => {
  beforeEach(() => {
    localStorage.clear()
    useLang.getState().setLang('ru')
    resetOttChannelsCache()
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useLang.getState().setLang('ru')
    resetOttChannelsCache()
  })

  it('маппит, фильтрует и сортирует справочник, кэширует по языку', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request) => json(SUBJECTS))
    vi.stubGlobal('fetch', fetchMock)

    const list = await fetchChannelSubjects()
    expect(list).toEqual([
      { id: '10', name: 'Общедоступный пакет', sortOrder: 1 },
      { id: '20', name: 'HD', sortOrder: 2 },
      { id: '40', name: 'Без сортировки', sortOrder: 999 },
    ])
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${OTT}/CacheClientJson/simple/json/ChannelSubject/list?lang=RUS`)

    // повторный вызов на том же языке — из кэша
    await fetchChannelSubjects()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // смена языка — новый запрос
    useLang.getState().setLang('en')
    await fetchChannelSubjects()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1][0])).toContain('lang=ENG')
  })

  it('возвращает пустой список при ошибке HTTP и не кэширует его', async () => {
    const fetchMock = vi.fn(async () => json({}, 500))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchChannelSubjects()).resolves.toEqual([])
    await expect(fetchChannelSubjects()).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('возвращает пустой список при исключении сети и при пустом ответе', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await expect(fetchChannelSubjects()).resolves.toEqual([])

    vi.stubGlobal('fetch', vi.fn(async () => json({ row: null })))
    await expect(fetchChannelSubjects()).resolves.toEqual([])
  })

  it('передаёт signal в fetch', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => json(SUBJECTS))
    vi.stubGlobal('fetch', fetchMock)

    await fetchChannelSubjects(controller.signal)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ signal: controller.signal, credentials: 'omit' })
  })
})

function packageChannel(name: string, overrides: Partial<OttChannel> = {}): OttChannel {
  return {
    bcid: `id-${name}`,
    bcname: name,
    num: '10',
    ottURL: `https://example.com/${encodeURIComponent(name)}/index.m3u8`,
    isOttEncrypted: '0',
    subjects: ['10'],
    ...overrides,
  }
}

/** Сеть, которая отдаёт справочник и указанные пакеты по порядку. */
function stubChannelsFetch(packages: Array<{ body?: unknown; status?: number; error?: unknown }>) {
  let pkgCall = 0
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    if (url.includes('ChannelSubject/list')) return json(SUBJECTS)
    if (url.includes('list_channels')) {
      const next = packages[pkgCall] ?? packages[packages.length - 1]
      pkgCall++
      if (next?.error) throw next.error
      return json(next?.body ?? {}, next?.status ?? 200)
    }
    return json({}, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('fetchOttChannels — загрузка, дедупликация, сортировка и кэш', () => {
  beforeEach(() => {
    localStorage.clear()
    useLang.getState().setLang('ru')
    resetOttChannelsCache()
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useLang.getState().setLang('ru')
    resetOttChannelsCache()
  })

  it('собирает каналы из пакетов, дедуплицирует по имени и нумерует сквозным образом', async () => {
    const fetchMock = stubChannelsFetch([
      { body: { channels_list: [
        packageChannel('Бета', { num: '5' }),
        packageChannel('Альфа', { num: '1' }),
        packageChannel('Бета', { num: '99' }),
        { ...packageChannel('Без HLS'), ottURL: 'https://example.com/a.mp4' },
        { ...packageChannel('Без имени'), bcname: '   ' },
      ] } },
      { body: { channels_list: [packageChannel('Гамма', { num: '1' })] } },
      { body: { channels_list: 'not-array' as unknown as OttChannel[] } },
      { status: 503 },
      { body: {} },
    ])

    const channels = await fetchOttChannels()

    expect(channels.map((c) => c.name)).toEqual(['Альфа', 'Гамма', 'Бета'])
    expect(channels.map((c) => c.number)).toEqual([1, 2, 3])
    expect(channels[0].category).toBe('Общедоступный пакет')

    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.filter((u) => u.includes('list_channels'))).toHaveLength(5)
    expect(urls.find((u) => u.includes('list_channels'))).toContain('lang=RUS')
    expect(urls.find((u) => u.includes('list_channels'))).toContain('channelPackageId=59028300')
  })

  it('останавливает перебор пакетов, как только набралось 50 каналов', async () => {
    const list = Array.from({ length: 60 }, (_, i) => packageChannel(`Канал ${i}`, { num: String(i + 1) }))
    const fetchMock = stubChannelsFetch([{ body: { channels_list: list } }])

    const channels = await fetchOttChannels()

    expect(channels).toHaveLength(60)
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('list_channels'))).toHaveLength(1)
  })

  it('пропускает пакеты с ошибкой сети, если другие пакеты дали каналы', async () => {
    stubChannelsFetch([
      { error: new Error('timeout') },
      { status: 500 },
      { body: { channels_list: [packageChannel('Рабочий')] } },
    ])

    const channels = await fetchOttChannels()
    expect(channels.map((c) => c.name)).toEqual(['Рабочий'])
  })

  it('бросает последнюю сетевую ошибку, если ни один пакет не ответил', async () => {
    stubChannelsFetch([
      { error: new Error('first') },
      { error: new Error('last') },
      { error: new Error('last') },
      { error: new Error('last') },
      { error: new Error('last') },
    ])

    await expect(fetchOttChannels()).rejects.toThrow('last')
  })

  it('бросает понятную ошибку, если пакеты ответили, но каналов нет', async () => {
    stubChannelsFetch([
      { body: { channels_list: [] } },
      { status: 404 },
      { body: {} },
    ])

    await expect(fetchOttChannels()).rejects.toThrow('OTT API: каналы не получены')
  })

  it('кэширует промис по языку и сбрасывает кэш после ошибки', async () => {
    let fail = true
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('ChannelSubject/list')) return json(SUBJECTS)
      if (fail) return json({}, 500)
      return json({ channels_list: [packageChannel('Канал')] })
    })
    vi.stubGlobal('fetch', fetchMock)

    const p1 = fetchOttChannels()
    const p2 = fetchOttChannels()
    expect(p1).toBe(p2)
    await expect(p1).rejects.toThrow('OTT API: каналы не получены')
    const callsAfterFail = fetchMock.mock.calls.length

    // ошибка не закэширована — следующий вызов снова идёт в сеть
    fail = false
    await expect(fetchOttChannels()).resolves.toHaveLength(1)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFail)

    // успешный результат переиспользуется
    const callsAfterSuccess = fetchMock.mock.calls.length
    await fetchOttChannels()
    expect(fetchMock.mock.calls.length).toBe(callsAfterSuccess)
  })

  it('при смене языка перезапрашивает каналы, а resetOttChannelsCache сбрасывает всё', async () => {
    const fetchMock = stubChannelsFetch([{ body: { channels_list: [packageChannel('Канал')] } }])

    await fetchOttChannels()
    await fetchOttChannels()
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('list_channels'))).toHaveLength(5)

    useLang.getState().setLang('be')
    await fetchOttChannels()
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.filter((u) => u.includes('list_channels') && u.includes('lang=BEL'))).toHaveLength(5)

    resetOttChannelsCache()
    const callsBeforeReset = fetchMock.mock.calls.length
    await fetchOttChannels()
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeReset)
  })
})
