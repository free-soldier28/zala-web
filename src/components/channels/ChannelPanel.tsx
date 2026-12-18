import { useEffect, useMemo, useRef, useState } from 'react'
import { filteredChannels, useChannels } from '../../store/channels'
import { useFavorites } from '../../store/favorites'
import { usePlayer } from '../../store/player'
import { ChannelCard } from './ChannelCard'
import { useT } from '../../i18n'

export function ChannelPanel() {
  const channelsState = useChannels()
  const favorites = useFavorites((s) => s.ids)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const listRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const t = useT()
  // категории, которые всегда видны в первом ряду (названия зависят от языка)
  const primaryCats = [t('all'), t('favorites'), 'HD']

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
        placeholder={t('searchChannels')}
        className="mb-3 w-full rounded-xl border border-surface-3 bg-surface px-4 py-2.5 text-sm text-ink-1 placeholder-ink-3 outline-none transition focus:border-surface-3 focus:bg-surface-1"
      />

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {channelsState.categories
          .filter((cat) => expanded || primaryCats.includes(cat) || cat === channelsState.activeCategory)
          .map((cat) => (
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

        {channelsState.categories.length > primaryCats.length && (
          <button
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs text-ink-3 transition hover:bg-surface-2 hover:text-ink-1"
          >
            {expanded ? t('showLess') : t('showMore')}
            <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 fill-none stroke-current transition-transform ${expanded ? 'rotate-180' : ''}`} strokeWidth="2.2">
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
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
          <p className="py-10 text-center text-sm text-ink-3">{t('nothingFound')}</p>
        )}
      </div>
    </div>
  )
}
