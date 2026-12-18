export interface Channel {
  id: string
  number: number
  name: string
  category: string
  /** все категории канала (subject-справочник OTT) */
  subjects?: string[]
  genre: string
  hd: boolean
  /** hex без '#', для генерации логотипа-заглушки */
  colorSeed: string
  /** HLS-поток канала */
  streamUrl: string
  /** реальный логотип (если есть) */
  logoUrl?: string
  /** откуда канал: мок или реальный API */
  source?: 'mock' | 'real'
  /** канал для взрослых: не запоминаем его как последний */
  adult?: boolean
}

export interface Programme {
  id: string
  channelId: string
  title: string
  genre: string
  /** timestamp начала, мс */
  start: number
  /** timestamp конца, мс */
  stop: number
  description?: string
  ageRating?: number
  /** постер передачи (если отдаёт API) */
  imageUrl?: string
}

export interface EpgDay {
  channelId: string
  /** начало суток (локально), мс */
  dateStart: number
  programmes: Programme[]
}
