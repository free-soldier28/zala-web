/**
 * Проверка обновлений APK через version.json в GitHub-релизе tv-apk.
 * Чистые функции — покрываются тестами.
 */

export interface VersionInfo {
  versionCode: number
  versionName: string
}

export type UpdateState =
  | 'checking'
  | 'latest'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'permission'
  | 'error'

export interface UpdateStatus {
  state: UpdateState
  current?: VersionInfo
  latest?: VersionInfo & { commit?: string; builtAt?: string }
  downloadUrl?: string
  progress?: number
  error?: string
}

const STATES: UpdateState[] = [
  'checking', 'latest', 'available', 'downloading', 'installing', 'permission', 'error',
]

function toVersion(value: unknown): VersionInfo | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const code = Number(v.versionCode)
  if (!Number.isFinite(code)) return null
  return {
    versionCode: code,
    versionName: typeof v.versionName === 'string' ? v.versionName : '',
  }
}

/** Разобрать ответ getVersionInfo() нативного моста. */
export function parseVersionInfo(raw: unknown): VersionInfo | null {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    return toVersion(data)
  } catch {
    return null
  }
}

/** Доступно ли обновление: версия на GitHub должна быть строго новее установленной. */
export function isUpdateAvailable(currentCode: number, latestCode: number): boolean {
  if (!Number.isFinite(currentCode) || !Number.isFinite(latestCode)) return false
  return latestCode > currentCode
}

/** Нормализовать статус из JS-моста (объект или JSON-строка). */
export function normalizeUpdateStatus(raw: unknown): UpdateStatus | null {
  let data: unknown = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!data || typeof data !== 'object') return null
  const obj = data as Record<string, unknown>
  const state = String(obj.state ?? '')
  if (!STATES.includes(state as UpdateState)) return null

  const status: UpdateStatus = { state: state as UpdateState }
  const current = toVersion(obj.current)
  if (current) status.current = current
  if (obj.latest && typeof obj.latest === 'object') {
    const latest = toVersion(obj.latest)
    if (latest) {
      const l = obj.latest as Record<string, unknown>
      status.latest = {
        ...latest,
        ...(typeof l.commit === 'string' ? { commit: l.commit } : {}),
        ...(typeof l.builtAt === 'string' ? { builtAt: l.builtAt } : {}),
      }
    }
  }
  if (typeof obj.downloadUrl === 'string' && obj.downloadUrl) status.downloadUrl = obj.downloadUrl
  if (typeof obj.error === 'string' && obj.error) status.error = obj.error
  const progress = Number(obj.progress)
  if (Number.isFinite(progress)) status.progress = Math.max(0, Math.min(100, progress))
  return status
}
