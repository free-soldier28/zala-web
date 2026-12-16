import type { Channel } from '../types'
import { MUTED_PALETTE } from './palette'

/** Публичные демо-HLS потоки (Mux / Apple) — работают из любого браузера. */
const DEMO_STREAMS = [
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  'https://test-streams.mux.dev/pts_shift/master.m3u8',
  'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
  'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
]

interface SeedChannel {
  name: string
  genre: string
  category: string
  hd?: boolean
}

const SEED: SeedChannel[] = [
  { name: 'Первый национальный', genre: 'Общие', category: 'Общедоступный пакет' },
  { name: 'Беларусь 1', genre: 'Общие', category: 'Общедоступный пакет' },
  { name: 'Беларусь 2', genre: 'Спорт', category: 'Общедоступный пакет' },
  { name: 'Беларусь 3', genre: 'Кино', category: 'Общедоступный пакет' },
  { name: 'Беларусь 5', genre: 'Общие', category: 'Общедоступный пакет', hd: true },
  { name: 'ОНТ', genre: 'Общие', category: 'Общедоступный пакет' },
  { name: 'СТВ', genre: 'Общие', category: 'Общедоступный пакет' },
  { name: 'НТВ Беларусь', genre: 'Общие', category: 'Общедоступный пакет' },
  { name: 'Россия 1', genre: 'Общие', category: 'Общедоступный пакет', hd: true },
  { name: 'Матч ТВ', genre: 'Спорт', category: 'Спорт', hd: true },
  { name: 'Матч Футбол 1', genre: 'Спорт', category: 'Спорт', hd: true },
  { name: 'Матч Арена', genre: 'Спорт', category: 'Спорт' },
  { name: 'Кинопоказ', genre: 'Кино', category: 'Кино' },
  { name: 'Кино Серия', genre: 'Кино', category: 'Кино', hd: true },
  { name: 'Наше Кино', genre: 'Кино', category: 'Кино' },
  { name: 'Discovery Channel', genre: 'Познавательные', category: 'Познавательные', hd: true },
  { name: 'National Geographic', genre: 'Познавательные', category: 'Познавательные', hd: true },
  { name: 'Animal Planet', genre: 'Познавательные', category: 'Познавательные' },
  { name: 'History Lab', genre: 'Познавательные', category: 'Познавательные' },
  { name: 'Cartoon Network', genre: 'Детские', category: 'Детские' },
  { name: ' Nickelodeon', genre: 'Детские', category: 'Детские' },
  { name: 'Мульт', genre: 'Детские', category: 'Детские' },
  { name: 'Eurosport 1', genre: 'Спорт', category: 'Спорт', hd: true },
  { name: 'IQ HI', genre: 'Познавательные', category: 'Познавательные' },
  { name: 'Music Box', genre: 'Музыка', category: 'Музыка' },
  { name: 'Bridge TV', genre: 'Музыка', category: 'Музыка', hd: true },
  { name: 'MTV Hits', genre: 'Музыка', category: 'Музыка' },
  { name: 'ТНТ International', genre: 'Развлекательные', category: 'Развлекательные' },
  { name: 'Пятница!', genre: 'Развлекательные', category: 'Развлекательные' },
  { name: 'ММА TV', genre: 'Спорт', category: 'Спорт' },
]

export const mockChannels: Channel[] = SEED.map((c, i) => ({
  id: `ch-${i + 1}`,
  number: i + 1,
  name: c.name.trim(),
  category: c.category,
  genre: c.genre,
  hd: c.hd ?? false,
  colorSeed: MUTED_PALETTE[i % MUTED_PALETTE.length],
  streamUrl: DEMO_STREAMS[i % DEMO_STREAMS.length],
}))

export const mockCategories = [
  'Все',
  'Избранное',
  'HD',
  ...Array.from(new Set(SEED.map((c) => c.category))),
]
