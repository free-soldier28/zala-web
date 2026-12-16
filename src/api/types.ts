export interface Channel {
  id: string
  number: number
  name: string
  category: string
  genre: string
  hd: boolean
  /** hex без '#', для генерации логотипа-заглушки */
  colorSeed: string
  /** только в моках: демо HLS-поток; в реальном API придёт с бэкенда */
  streamUrl: string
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
}

export interface EpgDay {
  channelId: string
  /** начало суток (локально), мс */
  dateStart: number
  programmes: Programme[]
}
