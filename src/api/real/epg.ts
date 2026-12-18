import type { Channel, EpgDay, Programme } from '../types'
import { OTT, PACKAGES } from './channels'

interface OttEpgItem {
  sdate?: string
  fdate?: string
  c_id?: string
  id?: string
  eid?: string
  name?: string
  desc?: string
  discr?: string
  genre?: string
  genre_id?: string
  al?: string
  alSort?: string
  isHD?: string | number
  /** постер/превью передачи */
  picture?: string
  img?: string
  image?: string
  logo?: string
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

/** Возрастной рейтинг приходит строкой «16+»/«0+» или числом. */
function toAge(v: string | number | undefined): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = parseInt(String(v), 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Постер передачи лежит в https://fe.svc.ott.zala.by/images/<path> */
function epgImageUrl(raw: string | undefined): string | undefined {
  const s = (raw ?? '').trim()
  if (!s) return undefined
  if (/^https?:\/\//i.test(s)) return s
  return `https://fe.svc.ott.zala.by/images/${s.replace(/^\/+/, '')}`
}

function mapEpgItem(item: OttEpgItem, channelId: string): Programme | null {
  const title = (item.name ?? '').trim()
  if (!title) return null
  const start = toMs(item.sdate)
  const stop = toMs(item.fdate)
  if (!start || !stop || stop <= start) return null
  const genre = (item.genre ?? '').trim()
  return {
    id: item.id || item.eid || `${channelId}-${start}`,
    channelId,
    title,
    // жанр из API; если не отдали — нейтральная подпись вместо пустоты
    genre: genre || 'Общие',
    start,
    stop,
    description: (item.desc ?? item.discr ?? '').trim() || undefined,
    ageRating: toAge(item.al ?? item.alSort),
    imageUrl: epgImageUrl(item.picture ?? item.img ?? item.image),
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

  for (const loc of candidateLocs()) {
    try {
      const url = `${OTT}/CacheClientJson/json/EPG/get_by_Chnnl?channelId=${encodeURIComponent(channel.id)}&locationId=${loc}&startUnixDt=${startUnix}&from=0&to=9999&lang=RUS`
      const res = await fetch(url, { signal, credentials: 'omit' })
      if (!res.ok) continue
      const json = (await res.json()) as OttEpgResponse
      const list = Array.isArray(json.epg_list) ? json.epg_list : []

      const programmes = list
        .map((it) => mapEpgItem(it, channel.id))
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
