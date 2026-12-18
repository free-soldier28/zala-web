import { cacheMigrate, cacheRead, cacheWrite } from '../cache'
import { API_LANG, useLang } from '../../i18n'

/**
 * Справочник жанров передач: в EPG приходит только id (`genre: "203704074"`),
 * название нужно искать здесь. Полный список — 7,5 тыс. строк, но по сети
 * это ~240 КБ gzip, поэтому грузим один раз и храним в localStorage.
 */
const GENRE_TTL = 7 * 24 * 60 * 60 * 1000
const GENRE_CACHE = 'genres.v1'

export const OTT_ORIGIN = 'https://fe.svc.ott.zala.by'

// названия жанров зависят от языка — кэш в памяти и в localStorage храним по языку
let genresCache: { lang: string; promise: Promise<Map<string, string>> } | null = null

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
  const lang = useLang.getState().lang
  const cacheKey = `${GENRE_CACHE}:${lang}`
  if (genresCache?.lang === lang) return genresCache.promise

  // до появления языков справочник лежал без суффикса — и был только русский
  if (lang === 'ru') cacheMigrate(GENRE_CACHE, cacheKey)
  const cached = cacheRead<[string, string][]>(cacheKey, GENRE_TTL)
  if (Array.isArray(cached) && cached.length) {
    const promise = Promise.resolve(new Map(cached))
    genresCache = { lang, promise }
    return promise
  }

  const promise = fetch(`${OTT_ORIGIN}/CacheClientJson/simple/json/ProgramGenre/list?lang=${API_LANG[lang]}`, { credentials: 'omit' })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`ProgramGenre ${res.status}`))))
    .then((json: unknown) => {
      const map = parseRows(json)
      if (map.size) cacheWrite(cacheKey, [...map])
      return map
    })
    .catch((e: unknown) => {
      // не кэшируем ошибку — следующая попытка снова пойдёт в сеть
      if (genresCache?.promise === promise) genresCache = null
      throw e
    })

  genresCache = { lang, promise }
  return promise
}
