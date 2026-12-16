import { useEffect, useMemo, useRef } from 'react'
import { filteredChannels, useChannels } from '../../store/channels'
import { useFavorites } from '../../store/favorites'
import { usePlayer } from '../../store/player'
import { ChannelCard } from './ChannelCard'
import { mockCategories } from '../../api/mock/channels'

export function ChannelPanel() {
  const channelsState = useChannels()
  const favorites = useFavorites((s) => s.ids)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { void channelsState.load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(
    () => filteredChannels(channelsState, favorites),
    [channelsState, favorites],
  )

  // автоскролл к текущему каналу
  useEffect(() => {
    if (!currentChannelId || !listRef.current) return
    const el = listRef.current.querySelector(`[data-channel="${currentChannelId}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [currentChannelId, visible.length])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <input
        type="search"
        value={channelsState.search}
        onChange={(e) => channelsState.setSearch(e.target.value)}
        placeholder="Поиск каналов…"
        className="mb-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/40 outline-none transition focus:border-red-500/50 focus:bg-white/10"
      />

      <div className="mb-3 flex flex-wrap gap-1.5">
        {mockCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => channelsState.setActiveCategory(cat)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              channelsState.activeCategory === cat
                ? 'bg-red-600 text-white shadow-lg shadow-red-600/25'
                : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {visible.map((ch) => {
          const epg = channelsState.ensureEpg(ch, new Date())
          const nowTs = Date.now()
          const now = epg?.programmes.find((p) => p.start <= nowTs && p.stop > nowTs)
          return (
            <div key={ch.id} data-channel={ch.id}>
              <ChannelCard channel={ch} now={now} />
            </div>
          )
        })}
        {!visible.length && (
          <p className="py-10 text-center text-sm text-white/40">Ничего не найдено</p>
        )}
      </div>
    </div>
  )
}
