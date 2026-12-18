import type { Channel, EpgDay, Programme } from '../types'
import { OTT, PACKAGES } from './channels'
import { fetchProgramGenres, OTT_ORIGIN } from './genres'
import { apiLang, t } from '../../i18n'

/** Поля ответа EPG/get_by_Chnnl (проверено на живом ответе 2026-12-18). */
interface OttEpgItem {
  sdate?: string
  fdate?: string
  c_id?: string
  id?: string
  eid?: string
  name?: string
  /** описание передачи */
  desc?: string
  /** НЕ описание, а маркер типа записи («EPG») */
  discr?: string
  /** id жанра, имя — в справочнике ProgramGenre */
  genre?: string
  /** id возрастного уровня (не сам рейтинг) */
  al?: string
  alSort?: string
  /** постер/превью передачи: https://fe.svc.ott.zala.by/images/<clogo> */
  clogo?: string
  year?: string
  country?: string
  isHD?: string | number
}

export interface OttEpgResponse {
  code?: number
  epg_list?: OttEpgItem[]
}

function toMs(sec: string | undefined): number {
  if (!sec) return 0
  const n = Number(sec)
  return Number.isFinite(n) && n > 0 ? n * 1000 : 0
}

/** Возрастной рейтинг в EPG зашит в название передачи: «Д/с "…" (12+)». */
const AGE_IN_TITLE = /\s*\((\d{1,2})\+\)\s*$/

/** Отдельные поля API приходят массивом вместо строки — приводим безопасно. */
function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ')
  return typeof v === 'string' ? v.trim() : ''
}

function epgImageUrl(raw: string | undefined): string | undefined {
  const s = (raw ?? '').trim()
  if (!s) return undefined
  if (/^https?:\/\//i.test(s)) return s
  return `${OTT_ORIGIN}/images/${s.replace(/^\/+/, '')}`
}

function mapEpgItem(item: OttEpgItem, channelId: string, genreNameById: Map<string, string>): Programme | null {
  const rawTitle = asText(item.name)
  if (!rawTitle) return null
  const start = toMs(item.sdate)
  const stop = toMs(item.fdate)
  if (!start || !stop || stop <= start) return null

  // «(12+)» убираем из названия — рейтинг показываем отдельным бейджем
  const age = AGE_IN_TITLE.exec(rawTitle)
  const title = age ? rawTitle.replace(AGE_IN_TITLE, '').trim() : rawTitle
  const genreId = asText(item.genre)
  const genre = genreNameById.get(genreId) ?? ''

  return {
    id: item.id || item.eid || `${channelId}-${start}`,
    channelId,
    title,
    // жанр из справочника; если не нашли — нейтральная подпись вместо id
    genre: genre || t('general'),
    start,
    stop,
    description: asText(item.desc) || undefined,
    ageRating: age ? Number(age[1]) : undefined,
    imageUrl: epgImageUrl(item.clogo),
  }
}

export function epgDayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}${m}${day}`
}

/** Запоминаем локацию, по которой EPG реально отвечает, чтобы не долбить все подряд. */
let workingLoc: string | null = null

/** Уникальные локации: в PACKAGES они повторяются, а нам нужен один запрос на локацию. */
const LOCS = [...new Set(PACKAGES.map((p) => p.loc))]

/** Сначала «своя» рабочая локация, затем остальные (без дублей). */
function candidateLocs(): string[] {
  return workingLoc ? [workingLoc, ...LOCS.filter((l) => l !== workingLoc)] : LOCS
}

/**
 * Публичный EPG OTT: EPG/get_by_Chnnl?channelId=<bcid>&startUnixDt=<unix>
 * Дает окно передач от заданного момента.
 */
export async function fetchOttEpg(channel: Channel, date: Date, signal?: AbortSignal): Promise<EpgDay | null> {
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const startUnix = Math.floor(dayStart / 1000)

  // справочник жанров нужен, чтобы превратить id в название; грузим параллельно
  // с EPG и не даём ему уронить выдачу, если он недоступен
  const genres = fetchProgramGenres().catch(() => new Map<string, string>())

  for (const loc of candidateLocs()) {
    try {
      const url = `${OTT}/CacheClientJson/json/EPG/get_by_Chnnl?channelId=${encodeURIComponent(channel.id)}&locationId=${loc}&startUnixDt=${startUnix}&from=0&to=9999&lang=${apiLang()}`
      const res = await fetch(url, { signal, credentials: 'omit' })
      if (!res.ok) continue
      const json = (await res.json()) as OttEpgResponse
      const list = Array.isArray(json.epg_list) ? json.epg_list : []
      const genreNameById = await genres

      const programmes = list
        .map((it) => mapEpgItem(it, channel.id, genreNameById))
        .filter((p): p is Programme => p !== null)
        .filter((p) => p.stop > dayStart)
        .sort((a, b) => a.start - b.start)

      if (programmes.length) {
        workingLoc = loc
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
        return { channelId: channel.id, dateStart: d.getTime(), programmes }
      }
      // пусто — возможно, в этой локации канала нет: пробуем следующую
    } catch {
      // ошибка сети — пробуем следующую локацию
    }
  }
  return null
}
