import { useEffect, useMemo, useRef, useState } from 'react'
import type { Programme } from '../api/types'
import { epgKeyFor, useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { useLang } from '../i18n'
import { measureArchiveDepth, readArchiveDepth } from '../api/real/archive'

const shiftDay = (delta: number, base = new Date()) => {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta)
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * Текущий канал и всё, что нужно экрану просмотра: «сейчас»/«далее»,
 * программа за три дня и реальная глубина архива. Общий для обычного
 * и телевизионного интерфейса.
 */
export function useCurrentChannel() {
  const channels = useChannels((s) => s.channels)
  const ensureEpg = useChannels((s) => s.ensureEpg)
  const load = useChannels((s) => s.load)
  const epgMap = useChannels((s) => s.epgByChannelDate)
  const epgSettled = useChannels((s) => s.epgSettled)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  // при смене языка программу нужно запросить заново — даже если канал тот же
  const lang = useLang((s) => s.lang)
  const [nowTs, setNowTs] = useState(Date.now())
  // глубина архива привязана к каналу: при переключении не отдаём плееру
  // глубину предыдущего канала, иначе старт архива нового канала отклонится
  const [depthInfo, setDepthInfo] = useState<{ id: string; sec: number | undefined }>({ id: '', sec: undefined })

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // проверяем сохранённый канал один раз при старте: он мог исчезнуть из списка
  // или оказаться «для взрослых» (такие мы не запоминаем, но старая запись могла остаться)
  const validatedRef = useRef(false)
  useEffect(() => {
    if (!channels.length) return
    const current = channels.find((c) => c.id === currentChannelId)
    if (current && !current.adult) { validatedRef.current = true; return }
    // взрослый канал, выбранный пользователем, — норма; из старого хранилища — заменяем
    if (current && validatedRef.current) return
    validatedRef.current = true
    const fallback = channels.find((c) => !c.adult) ?? channels[0]
    setChannel(fallback.id)
  }, [currentChannelId, channels, setChannel])

  const channel = channels.find((c) => c.id === currentChannelId)

  // программа нужна за три дня: вчера — для перемотки по архиву через полночь,
  // завтра — чтобы «Далее» работало, когда идёт последняя передача дня
  const dayDates = useMemo(() => {
    const base = new Date(nowTs)
    return { prev: shiftDay(-1, base), today: shiftDay(0, base), next: shiftDay(1, base) }
  }, [nowTs])

  useEffect(() => {
    if (!channel || channel.source !== 'real') return
    void ensureEpg(channel, dayDates.prev)
    void ensureEpg(channel, dayDates.next)
  }, [channel, dayDates, ensureEpg, lang])

  // подписка на epgMap обязательна: иначе программа, пришедшая из сети,
  // не отрисуется до следующего тика таймера (выглядело как «долго грузится»)
  const epgKey = channel ? epgKeyFor(channel.id, new Date()) : ''
  const day = channel ? (epgMap.get(epgKey) ?? ensureEpg(channel, new Date())) : undefined
  const epgPending = Boolean(channel) && !day && !epgSettled.has(epgKey)
  const prevDay = channel ? epgMap.get(epgKeyFor(channel.id, dayDates.prev)) : undefined
  const nextDay = channel ? epgMap.get(epgKeyFor(channel.id, dayDates.next)) : undefined

  const programmes: Programme[] = [
    ...(prevDay?.programmes ?? []),
    ...(day?.programmes ?? []),
    ...(nextDay?.programmes ?? []),
  ]
  const now = programmes.find((p) => p.start <= nowTs && p.stop > nowTs)
  const next = programmes.find((p) => p.start > nowTs)
  const restOfDay = programmes.filter((p) => p.stop > nowTs).slice(1, 8)

  // реальная глубина архива у каждого канала своя — измеряем по потоку и кэшируем
  useEffect(() => {
    if (!channel || channel.source !== 'real') {
      setDepthInfo((prev) => (prev.id === '' && prev.sec === undefined ? prev : { id: '', sec: undefined }))
      return
    }
    const id = channel.id
    let alive = true
    const cached = readArchiveDepth(id)
    setDepthInfo((prev) => (prev.id === id && prev.sec === cached ? prev : { id, sec: cached }))
    void measureArchiveDepth(id, channel.streamUrl).then((sec) => {
      if (alive) setDepthInfo({ id, sec })
    })
    return () => { alive = false }
  }, [channel?.id, channel?.source, channel?.streamUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  const archiveDepth = channel && channel.source === 'real'
    ? (depthInfo.id === channel.id ? depthInfo.sec : readArchiveDepth(channel.id))
    : undefined

  return { channel, now, next, programmes, restOfDay, epgPending, archiveDepth, nowTs, dayDates }
}
