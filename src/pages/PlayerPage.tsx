import { useEffect, useMemo, useState } from 'react'
import { useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { VideoPlayer } from '../components/player/VideoPlayer'
import { ChannelPanel } from '../components/channels/ChannelPanel'
import { ChannelLogo } from '../components/channels/ChannelLogo'

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

export function PlayerPage() {
  const { channels, ensureEpg, load } = useChannels()
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const setChannel = usePlayer((s) => s.setChannel)
  const [nowTs, setNowTs] = useState(Date.now())

  useEffect(() => {
    const t = window.setInterval(() => setNowTs(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!currentChannelId && channels.length) setChannel(channels[0].id)
  }, [currentChannelId, channels, setChannel])

  const channel = channels.find((c) => c.id === currentChannelId)

  const day = useMemo(
    () => (channel ? ensureEpg(channel, new Date()) : undefined),
    [channel, ensureEpg, nowTs],
  )

  const now = day?.programmes.find((p) => p.start <= nowTs && p.stop > nowTs)
  const next = day?.programmes.find((p) => p.start > nowTs)
  const restOfDay = day?.programmes.filter((p) => p.stop > nowTs).slice(1, 8) ?? []

  if (!channel) {
    return <div className="grid h-full place-items-center text-ink-3">Загрузка каналов…</div>
  }

  return (
    <div className="grid h-full min-h-0 gap-6 lg:grid-cols-[340px_1fr]">
      <aside className="order-2 hidden min-h-0 lg:order-1 lg:block">
        <div className="h-full rounded-2xl bg-surface-1 p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
          <ChannelPanel />
        </div>
      </aside>

      <main className="order-1 min-h-0 min-w-0 space-y-6 overflow-y-auto pr-1 lg:order-2">
        <VideoPlayer
          src={channel.streamUrl}
          title={channel.name}
          subtitle={now ? `${fmtTime(now.start)}–${fmtTime(now.stop)} · ${now.title}` : undefined}
        />

        {/* Сейчас / Далее */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-surface-2 p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-3">Сейчас</p>
            <p className="text-[13px] font-semibold text-ink-1">{now?.title ?? '—'}</p>
            {now && <p className="mt-0.5 text-sm tabular-nums text-ink-3">{fmtTime(now.start)} – {fmtTime(now.stop)}</p>}
          </div>
          <div className="rounded-xl bg-surface-1 p-4 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-3">Далее</p>
            <p className="text-[13px] font-semibold text-ink-1">{next?.title ?? '—'}</p>
            {next && <p className="mt-0.5 text-sm tabular-nums text-ink-3">{fmtTime(next.start)} – {fmtTime(next.stop)}</p>}
          </div>
        </div>

        {/* Программа дня */}
        <section>
          <h2 className="mb-3 flex items-center gap-3 text-[13px] font-semibold uppercase tracking-wider text-ink-3">
            Программа канала
            <span className="flex items-center gap-2 normal-case tracking-normal">
              <ChannelLogo channel={channel} size="sm" />
              <span className="font-medium text-ink-1">{channel.name}</span>
            </span>
          </h2>
          <div className="overflow-hidden rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_theme(colors.surface-3)]">
            {restOfDay.map((p, i) => (
              <div
                key={p.id}
                className={`flex items-baseline gap-4 border-t border-surface-2 px-4 py-2.5 first:border-0 hover:bg-surface-2 ${
                  i === 0 ? 'bg-surface-2' : ''
                }`}
              >
                <span className="w-12 shrink-0 text-sm tabular-nums text-ink-3">{fmtTime(p.start)}</span>
                <span className={`truncate text-sm ${i === 0 ? 'font-semibold text-ink-1' : 'text-ink-2'}`}>{p.title}</span>
                {p.ageRating ? <span className="ml-auto shrink-0 text-xs text-ink-3">{p.ageRating}+</span> : <span className="ml-auto" />}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
