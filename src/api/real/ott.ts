/** Общие helpers публичного OTT API Зала. */
export const OTT_ORIGIN = 'https://fe.svc.ott.zala.by'

/** Отдельные поля API приходят массивом вместо строки — приводим безопасно. */
export function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ')
  return typeof v === 'string' ? v.trim() : ''
}
