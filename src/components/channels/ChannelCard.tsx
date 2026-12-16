import type { Channel, Programme } from '../../api'
import { ChannelLogo } from './ChannelLogo'
import { useFavorites } from '../../store/favorites'
import { usePlayer } from '../../store/player'

interface Props {
  channel: Channel
  now?: Programme
}

export function ChannelCard({ channel, now }: Props) {
  const currentId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  const fav = useFavorites()
  const active = currentChannelActive(currentId, channel.id)
  const isFav = fav.ids.includes(channel.id)

  return (
    <button
      onClick={() => setChannel(channel.id)}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
        active
          ? 'border-red-500/60 bg-red-500/10'
          : 'border-transparent bg-white/5 hover:bg-white/10'
      }`}
    >
      <span className="w-6 shrink-0 text-right text-xs tabular-nums text-white/40">{channel.number}</span>
      <ChannelLogo channel={channel} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-white">{channel.name}</span>
          {channel.hd && <span className="rounded bg-white/10 px-1 text-[10px] font-bold text-white/70">HD</span>}
        </span>
        <span className="block truncate text-xs text-white/50">
          {now ? `${fmtTime(now.start)} ${now.title}` : '—'}
        </span>
      </span>
      <span
        role="button"
        tabIndex={0}
        aria-label="В избранное"
        onClick={(e) => { e.stopPropagation(); fav.toggle(channel.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); fav.toggle(channel.id) } }}
        className={`shrink-0 rounded-lg p-1.5 transition hover:bg-white/10 ${isFav ? 'text-amber-400' : 'text-white/30'}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
          <path d="m12 21-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21z" />
        </svg>
      </span>
    </button>
  )
}

function currentChannelActive(currentId: string | null, id: string) {
  return currentId === id
}

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}
