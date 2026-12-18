import { cacheRead, cacheWrite } from '../cache'

/**
 * Справочник жанров передач: в EPG приходит только id (`genre: "203704074"`),
 * название нужно искать здесь. Полный список — 7,5 тыс. строк, но по сети
 * это ~240 КБ gzip, поэтому грузим один раз и храним в localStorage.
 */
const GENRE_CACHE = 'genres.v1'
const GENRE_TTL = 7 * 24 * 60 * 60 * 1000

export const OTT_ORIGIN = 'https://fe.svc.ott.zala.by'

let genresPromise: Promise<Map<string, string>> | null = null

type GenreRow = { ProgramGenre_ID?: string; ProgramGenre_name?: unknown; ProgramGenre_externalId?: unknown }

/** В API поле иногда приходит массивом (локализации) — приводим к строке. */
function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ')
  return typeof v === 'string' ? v.trim() : ''
}

function parseRows(json: unknown): Map<string, string> {
  const map = new Map<string, string>()
  const rows = (json as { row?: unknown })?.row
  if (!Array.isArray(rows)) return map
  for (const r of rows as GenreRow[]) {
    const id = String(r?.ProgramGenre_ID ?? '')
    const name = asText(r?.ProgramGenre_name) || asText(r?.ProgramGenre_externalId)
    if (id && name) map.set(id, name)
  }
  return map
}

export function fetchProgramGenres(): Promise<Map<string, string>> {
  if (genresPromise) return genresPromise

  const cached = cacheRead<[string, string][]>(GENRE_CACHE, GENRE_TTL)
  if (Array.isArray(cached) && cached.length) {
    const map = new Map(cached)
    genresPromise = Promise.resolve(map)
    return genresPromise
  }

  genresPromise = fetch(`${OTT_ORIGIN}/CacheClientJson/simple/json/ProgramGenre/list?lang=RUS`, { credentials: 'omit' })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`ProgramGenre ${res.status}`))))
    .then((json: unknown) => {
      const map = parseRows(json)
      if (map.size) cacheWrite(GENRE_CACHE, [...map])
      return map
    })
    .catch((e: unknown) => {
      genresPromise = null // не кэшируем ошибку — следующая попытка снова пойдёт в сеть
      throw e
    })

  return genresPromise
}
