import type { Programme, EpgDay } from '../types'
import { mockChannels } from './channels'

/** Детерминированный PRNG (mulberry32) — EPG стабилен между перезагрузками. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const TITLES: Record<string, string[]> = {
  'Общие': ['Вечерний эфир', 'Новости дня', 'Ток-шоу: Прямой разговор', 'Документальный проект', 'Концерт классической музыки', 'Мелодрама', 'Комедийный сериал', 'Клуб кинопутешествий'],
  'Спорт': ['Чемпионат. Обзор тура', 'Матч прямо сейчас', 'Биатлон: гонка преследования', 'Хоккей КХЛ', 'Футбол. Товарищеский матч', 'МMA Series Classic', 'Фигурное катание', 'Формула: разбор заездов'],
  'Кино': ['Ночной сеанс', 'Комедия недели', 'Триллер', 'Фантастика: цикл', 'Ретро-кинотеатр', 'Боевик вечера', 'Драма', 'Семейный фильм'],
  'Познавательные': ['Загадки океана', 'Планета дикая', 'Как это устроено', 'Тайны истории', 'Космос: неизвестное', 'Городские легенды', 'Технологии будущего', 'Мир вокруг нас'],
  'Детские': ['Мультсериал: серия 12', 'Утренний мультик', 'Приключения кота', 'Школа волшебства', 'Спортивный клуб для детей', 'Рисуем вместе', 'Сказка на ночь', 'Мультфильмы СССР'],
  'Музыка': ['Хит-парад', 'Клипы 90-х', 'Акустика вечера', 'Джаз-сессия', 'Концерт недели', 'Новинки чартов', 'Ретро-волна', 'Ночная смена: микс'],
  'Развлекательные': ['Стендап вечер', 'Импровизация', 'Репортаж из города', 'Кулинарное шоу', 'Путешествия по Беларуси', 'Вечеринка выходного дня', 'Игровое шоу', 'Юморина'],
}

const DAY_MS = 24 * 3600 * 1000

function programmesForChannel(channelId: string, genre: string, dayStart: number): Programme[] {
  const rand = rng(hashString(channelId) ^ (dayStart / DAY_MS))
  const titles = TITLES[genre] ?? TITLES['Общие']
  const out: Programme[] = []
  let t = dayStart
  const dayEnd = dayStart + DAY_MS
  let idx = 0
  while (t < dayEnd) {
    const dur = (15 + Math.floor(rand() * 8) * 15) * 60 * 1000 // 15..120 мин, кратно 15
    const end = Math.min(t + dur, dayEnd)
    out.push({
      id: `${channelId}-${dayStart}-${idx}`,
      channelId,
      title: titles[Math.floor(rand() * titles.length)],
      genre,
      start: t,
      stop: end,
      ageRating: [6, 12, 16, 0][Math.floor(rand() * 4)],
    })
    t = end
    idx++
  }
  return out
}

export function getEpgDay(channelId: string, date: Date): EpgDay {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return {
    channelId,
    dateStart: d.getTime(),
    programmes: programmesForChannel(channelId, 'Общие', d.getTime()),
  }
}

/** Программа на канал с корректным жанром (используется UI). */
export function getEpgDayByChannel(channel: { id: string; genre: string }, date: Date): EpgDay {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return {
    channelId: channel.id,
    dateStart: d.getTime(),
    programmes: programmesForChannel(channel.id, channel.genre, d.getTime()),
  }
}

export function getEpgRange(
  channels: { id: string; genre: string }[],
  startDate: Date,
  days: number,
): EpgDay[] {
  const out: EpgDay[] = []
  for (let i = 0; i < days; i++) {
    for (const ch of channels) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
      out.push(getEpgDayByChannel(ch, d))
    }
  }
  return out
}

export function findProgrammeAt(channelId: string, at: number, programmes: Programme[]): Programme | undefined {
  return programmes.find((p) => p.channelId === channelId && p.start <= at && p.stop > at)
}

export const allChannelIds = mockChannels.map((c) => c.id)
