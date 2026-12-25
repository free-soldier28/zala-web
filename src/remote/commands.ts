/**
 * Исполнение команд сервера управления в ZALA-плеере.
 * Вынесено из React-хука, чтобы покрывать тестами без DOM.
 */
import type { Channel } from '../api/types'
import type { PlayerApi } from '../components/player/VideoPlayer'
import type { Lang } from '../i18n'

export interface RemoteCommand {
  id?: string
  action: string
  channelId?: string
  number?: number
  name?: string
  query?: string
  muted?: boolean
  deltaSec?: number
  delta?: number
  volume?: number
  lang?: string
}

export interface RemoteTarget {
  channels: Channel[]
  current?: Channel
  /** включить канал из списка (как выбор в панели) */
  selectChannel(channel: Channel): void
  /** шаг по списку каналов: 1 — следующий, -1 — предыдущий */
  stepChannel(delta: 1 | -1): void
  /** текущий API плеера (может быть null, пока плеер не отрисован) */
  getApi(): PlayerApi | null
  /**
   * Плеер сейчас не показан (например, открыта программа передач): запомнить
   * команду до его появления; true — команда принята в очередь.
   */
  deferCommand?(cmd: RemoteCommand): boolean
  /** «назад» на текущем экране; false — обрабатывать нечего */
  back?(): boolean
  getLanguage(): Lang
  setLanguage(lang: Lang): void
  isFavorite(channelId: string): boolean
  addFavorite(channelId: string): void
  removeFavorite(channelId: string): void
}

export interface RemoteResult {
  ok: boolean
  error?: string
}

const LANG_CYCLE: Lang[] = ['ru', 'en', 'be']

/** Команды, которым нужен плеер на экране. */
const PLAYER_ACTIONS = new Set([
  'play', 'pause', 'play_pause', 'mute', 'mute_toggle', 'volume_up', 'volume_down', 'volume_set',
  'step_archive', 'archive_back', 'archive_forward', 'live', 'programme_start',
])

function normalizeName(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Поиск канала по id/номеру/названию/жанру, если сервер не прислал channelId. */
export function findRemoteChannel(
  channels: Channel[],
  cmd: Pick<RemoteCommand, 'channelId' | 'number' | 'query' | 'name'>,
): Channel | undefined {
  const list = channels.filter((c) => !c.adult)
  if (cmd.channelId) {
    const byId = list.find((c) => c.id === cmd.channelId)
    if (byId) return byId
  }
  if (cmd.number !== undefined && cmd.number !== null) {
    const byNumber = list.find((c) => c.number === Number(cmd.number))
    if (byNumber) return byNumber
  }
  const raw = cmd.query ?? cmd.name ?? ''
  const norm = normalizeName(raw)
  if (!norm) return undefined
  if (/^\d{1,3}$/.test(norm)) {
    const byNumber = list.find((c) => c.number === Number(norm))
    if (byNumber) return byNumber
  }
  const exact = list.find((c) => normalizeName(c.name) === norm)
  if (exact) return exact
  if (norm.length >= 3) {
    const partial = list.find((c) => {
      const n = normalizeName(c.name)
      return n.includes(norm) || norm.includes(n)
    })
    if (partial) return partial
    const byGenre = list.find((c) =>
      [c.category, c.genre, ...(c.subjects ?? [])].some((field) => normalizeName(field).includes(norm)),
    )
    if (byGenre) return byGenre
  }
  return undefined
}

/** Выполнить одну команду сервера. */
export function executeRemoteCommand(cmd: RemoteCommand, target: RemoteTarget): RemoteResult {
  const action = String(cmd?.action ?? '')
  const api = () => target.getApi()

  // плеер не показан (страница программы, диагностика): команду ему выполним,
  // когда он вернётся на экран
  if (PLAYER_ACTIONS.has(action) && !api() && target.deferCommand?.(cmd)) return { ok: true }

  switch (action) {
    case 'channel': {
      const channel = findRemoteChannel(target.channels, cmd)
      if (!channel) return { ok: false, error: 'channel_not_found' }
      target.selectChannel(channel)
      return { ok: true }
    }
    case 'channel_next':
      target.stepChannel(1)
      return { ok: true }
    case 'channel_prev':
      target.stepChannel(-1)
      return { ok: true }
    case 'play': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      if (!a.playing) a.togglePlay()
      return { ok: true }
    }
    case 'pause': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      if (a.playing) a.togglePlay()
      return { ok: true }
    }
    case 'play_pause': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      a.togglePlay()
      return { ok: true }
    }
    case 'mute': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      a.setMute(cmd.muted !== false)
      return { ok: true }
    }
    case 'mute_toggle': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      a.setMute(!a.muted)
      return { ok: true }
    }
    case 'volume_up':
    case 'volume_down': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      const raw = Math.abs(Number(cmd.delta ?? 0.1))
      const delta = Number.isFinite(raw) && raw > 0 ? raw : 0.1
      const next = Math.min(1, Math.max(0, a.volume + (action === 'volume_up' ? delta : -delta)))
      a.setVolume(next)
      return { ok: true }
    }
    case 'volume_set': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      const raw = Number(cmd.volume)
      if (!Number.isFinite(raw)) return { ok: false, error: 'invalid_volume' }
      a.setVolume(Math.min(1, Math.max(0, raw)))
      return { ok: true }
    }
    case 'step_archive':
    case 'archive_back':
    case 'archive_forward': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      // на канале без архива перемотка лишь сменила бы адрес потока
      if (!a.archiveAvailable) return { ok: false, error: 'archive_unavailable' }
      const raw = Number(cmd.deltaSec ?? 60)
      if (!Number.isFinite(raw) || raw === 0) return { ok: false, error: 'invalid_delta' }
      const delta = action === 'archive_back' ? -Math.abs(raw)
        : action === 'archive_forward' ? Math.abs(raw)
        : raw
      a.stepArchive(delta)
      return { ok: true }
    }
    case 'live': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      a.goLive()
      return { ok: true }
    }
    case 'programme_start': {
      const a = api()
      if (!a) return { ok: false, error: 'player_not_ready' }
      if (!a.prog) return { ok: false, error: 'no_programme' }
      if (!a.archiveAvailable) return { ok: false, error: 'archive_unavailable' }
      a.seekTo(a.prog.start)
      return { ok: true }
    }
    case 'favorite_add':
    case 'favorite_remove':
    case 'favorite_toggle': {
      const channel = cmd.channelId || cmd.query || cmd.name
        ? findRemoteChannel(target.channels, {
          channelId: cmd.channelId,
          query: cmd.query,
          name: cmd.name,
          number: cmd.number,
        })
        : target.current
      if (!channel) return { ok: false, error: 'no_current_channel' }
      if (action === 'favorite_add') target.addFavorite(channel.id)
      else if (action === 'favorite_remove') target.removeFavorite(channel.id)
      else if (target.isFavorite(channel.id)) target.removeFavorite(channel.id)
      else target.addFavorite(channel.id)
      return { ok: true }
    }
    case 'set_language': {
      const lang = String(cmd.lang ?? '').toLowerCase()
      if (!LANG_CYCLE.includes(lang as Lang)) return { ok: false, error: 'invalid_language' }
      target.setLanguage(lang as Lang)
      return { ok: true }
    }
    case 'language_next': {
      const cur = target.getLanguage()
      const i = LANG_CYCLE.indexOf(cur)
      target.setLanguage(LANG_CYCLE[(i + 1) % LANG_CYCLE.length])
      return { ok: true }
    }
    case 'back':
      return target.back?.() ? { ok: true } : { ok: false, error: 'unknown_action' }
    default:
      return { ok: false, error: 'unknown_action' }
  }
}
