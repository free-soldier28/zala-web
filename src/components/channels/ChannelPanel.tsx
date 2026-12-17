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
        className="mb-3 w-full rounded-xl border border-surface-3 bg-surface px-4 py-2.5 text-sm text-ink-1 placeholder-ink-3 outline-none transition focus:border-surface-3 focus:bg-surface-1"
      />

      <div className="mb-3 flex flex-wrap gap-1.5">
        {mockCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => channelsState.setActiveCategory(cat)}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              channelsState.activeCategory === cat
                ? 'border-surface-3 bg-surface-2 font-semibold text-ink-1'
                : 'border-surface-3/60 bg-surface-1 text-ink-2 hover:bg-surface-2 hover:text-ink-1'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {visible.map((ch) => {
          // В реальном режиме не грузим EPG на каждый канал списка —
          // это сотни запросов и подвешивает браузер. Программа грузится
          // только для выбранного канала (PlayerPage) и в сетке EPG.
          const epg = ch.source === 'real' ? undefined : channelsState.ensureEpg(ch, new Date())
          const nowTs = Date.now()
          const now = epg?.programmes.find((p) => p.start <= nowTs && p.stop > nowTs)
          return (
            <div key={ch.id} data-channel={ch.id}>
              <ChannelCard channel={ch} now={now} showLiveDot={ch.id === currentChannelId} />
            </div>
          )
        })}
        {!visible.length && (
          <p className="py-10 text-center text-sm text-ink-3">Ничего не найдено</p>
        )}
      </div>
    </div>
  )
}
