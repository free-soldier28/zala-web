import type { Channel, Programme } from '../../api'
import { ChannelLogo } from './ChannelLogo'
import { useFavorites } from '../../store/favorites'
import { usePlayer } from '../../store/player'

interface Props {
  channel: Channel
  now?: Programme
  /** точка «идёт сейчас» — только у активного канала */
  showLiveDot?: boolean
}

export function ChannelCard({ channel, now, showLiveDot = false }: Props) {
  const currentId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  const fav = useFavorites()
  const active = currentId === channel.id
  const isFav = fav.ids.includes(channel.id)

  return (
    <button
      onClick={() => setChannel(channel.id)}
      className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition ${
        active
          ? 'bg-surface-2 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]'
          : 'hover:bg-surface-2/60'
      }`}
    >
      <span className="w-6 shrink-0 text-right text-xs tabular-nums text-ink-3">{channel.number}</span>
      <ChannelLogo channel={channel} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] ${active ? 'font-semibold text-white' : 'text-ink-1'}`}>{channel.name}</span>
        <span className="flex items-center gap-1.5 truncate text-xs text-ink-3">
          {now && showLiveDot && (
            <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-live" aria-label="идёт сейчас" />
          )}
          {now ? `${fmtTime(now.start)} ${now.title}` : '—'}
        </span>
      </span>
      {channel.hd && <span className="shrink-0 rounded bg-surface-3 px-1 text-[10px] font-bold text-ink-2">HD</span>}
      <span
        role="button"
        tabIndex={0}
        aria-label="В избранное"
        onClick={(e) => { e.stopPropagation(); fav.toggle(channel.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); fav.toggle(channel.id) } }}
        className={`shrink-0 rounded-lg p-1.5 transition hover:bg-surface-3 ${isFav ? 'text-live/80' : 'text-ink-3'}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
          <path d="m12 21-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21z" />
        </svg>
      </span>
    </button>
  )
}

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}
