import type { Channel } from '../types'
import { MUTED_PALETTE } from '../mock/palette'
import { apiLang, t } from '../../i18n'

/** Публичный OTT API Зала (CORS: *). */
export const OTT = 'https://fe.svc.ott.zala.by'

/** Публичные пакеты/локации (из открытых M3U-генераторов). */
export const PACKAGES: Array<{ pkg: string; loc: string }> = [
  { pkg: '59028300', loc: '1111' },
  { pkg: '5471515', loc: '10000081' },
  { pkg: '9119099', loc: '10000081' },
  { pkg: '9119102', loc: '10000081' },
  { pkg: '47320362', loc: '10000081' },
]

export interface OttChannel {
  bcid?: string
  bcname?: string
  num?: string | number
  logo?: string
  ottURL?: string | string[]
  smlOttURL?: string | string[]
  tstvOttURL?: string | string[]
  plOttURL?: string | string[]
  isOttEncrypted?: string | number
  videoServerProtocol?: string
  isErotic?: string | number
  is_crypted?: string | number
  subjects?: string[]
}

export interface OttChannelsResponse {
  code?: number
  channels_list?: OttChannel[]
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

function pickUrl(v: string | string[] | undefined): string {
  const raw = Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
  return String(raw)
}

/** Логотип канала лежит в https://fe.svc.ott.zala.by/images/<logo> */
export function ottLogoUrl(logo?: string): string | undefined {
  if (!logo || typeof logo !== 'string' || !logo.trim()) return undefined
  if (/^https?:\/\//i.test(logo)) return logo
  return `${OTT}/images/${logo.replace(/^\/+/, '')}`
}

function isHlsUrl(u: string): boolean {
  return /\.m3u8(\?|$)/i.test(u)
}

/** Справочник категорий (subjects): id → имя. */
export interface SubjectInfo {
  id: string
  name: string
  sortOrder: number
}

// кэш храним по языку: названия категорий зависят от lang
let subjectsCache: { lang: string; list: SubjectInfo[] } | null = null

export async function fetchChannelSubjects(signal?: AbortSignal): Promise<SubjectInfo[]> {
  const lang = apiLang()
  if (subjectsCache?.lang === lang) return subjectsCache.list
  try {
    const res = await fetch(`${OTT}/CacheClientJson/simple/json/ChannelSubject/list?lang=${lang}`, { signal, credentials: 'omit' })
    if (!res.ok) return []
    const json = (await res.json()) as { row?: Array<Record<string, unknown>> }
    const rows = Array.isArray(json.row) ? json.row : []
    const list = rows
      .map((r) => ({
        id: String(r.ChannelSubject_ID ?? ''),
        name: String(r.ChannelSubject_name ?? '').trim(),
        sortOrder: Number(r.ChannelSubject_sortOrder ?? 999),
      }))
      .filter((s) => s.id && s.name)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    subjectsCache = { lang, list }
    return list
  } catch {
    return []
  }
}

export function mapOttChannel(c: OttChannel, index: number, subjectNameById?: Map<string, string>): Channel | null {
  const name = (c.bcname ?? '').trim()
  if (!name) return null

  const streamUrl = pickUrl(c.ottURL) || pickUrl(c.smlOttURL) || ''
  if (!streamUrl || !isHlsUrl(streamUrl)) return null

  const encrypted = String(c.isOttEncrypted ?? c.is_crypted ?? '0') !== '0'
  if (encrypted) return null

  const id = c.bcid || `ott-${index}`
  const subjects = Array.isArray(c.subjects)
    ? c.subjects.map((s) => subjectNameById?.get(String(s)) ?? '').filter(Boolean)
    : []
  const isHd = subjects.includes('HD') || String((c as { isHD?: string | number }).isHD ?? '') === '1' || /HD|FHD|UHD|4K/i.test(name)
  const primary = subjects.find((s) => s !== 'HD') ?? t('general')

  return {
    id,
    number: Number(c.num) || index + 1,
    name,
    category: primary,
    subjects,
    genre: primary,
    hd: isHd,
    colorSeed: MUTED_PALETTE[hash(name) % MUTED_PALETTE.length],
    streamUrl: streamUrl.replace(/^http:\/\//, 'https://'),
    logoUrl: ottLogoUrl(c.logo),
    source: 'real',
    // признак «для взрослых» — только флаг isErotic из API
    adult: String(c.isErotic) === '1',
  }
}

/**
 * Один и тот же список запрашивают и getChannels(), и getCategories().
 * Держим общий промис: 328 КБ JSON скачиваются один раз, а не дважды.
 */
let channelsCache: { lang: string; promise: Promise<Channel[]> } | null = null

export function fetchOttChannels(): Promise<Channel[]> {
  const lang = apiLang()
  if (channelsCache?.lang !== lang) {
    const promise = loadOttChannels().catch((e: unknown) => {
      // ошибку не кэшируем — следующая попытка пойдёт в сеть
      if (channelsCache?.promise === promise) channelsCache = null
      throw e
    })
    channelsCache = { lang, promise }
  }
  return channelsCache.promise
}

export function resetOttChannelsCache(): void {
  channelsCache = null
  subjectsCache = null
}

/** Загружает каналы из публичных пакетов, дедуплицирует по имени. */
async function loadOttChannels(signal?: AbortSignal): Promise<Channel[]> {
  const results: Channel[] = []
  const seen = new Set<string>()
  let lastErr: unknown = null

  const subjects = await fetchChannelSubjects(signal)
  const subjectNameById = new Map(subjects.map((s) => [s.id, s.name]))

  for (const { pkg, loc } of PACKAGES) {
    try {
      const url = `${OTT}/CacheClientJson/json/ChannelPackage/list_channels?channelPackageId=${pkg}&locationId=${loc}&from=0&to=9999&lang=${apiLang()}`
      const res = await fetch(url, { signal, credentials: 'omit' })
      if (!res.ok) continue
      const json = (await res.json()) as OttChannelsResponse
      const list = Array.isArray(json.channels_list) ? json.channels_list : []

      for (const c of list) {
        const name = (c.bcname ?? '').trim()
        if (!name || seen.has(name)) continue
        const mapped = mapOttChannel(c, results.length, subjectNameById)
        if (mapped) { seen.add(name); results.push(mapped) }
      }
      if (results.length >= 50) break // первый содержательный пакет — хватит
    } catch (e) {
      lastErr = e
    }
  }

  if (lastErr && results.length === 0) throw lastErr
  if (!results.length) throw new Error('OTT API: каналы не получены')

  // сортируем по исходному номеру, затем по имени
  results.sort((a, b) => a.number - b.number || a.name.localeCompare(b.name, 'ru'))
  // в API номера повторяются (региональные версии каналов) — делаем сквозную нумерацию
  results.forEach((c, i) => { c.number = i + 1 })
  return results
}
