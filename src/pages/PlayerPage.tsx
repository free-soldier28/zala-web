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
    return <div className="grid h-full place-items-center text-white/50">Загрузка каналов…</div>
  }

  return (
    <div className="grid h-full min-h-0 gap-6 lg:grid-cols-[340px_1fr]">
      <aside className="order-2 hidden min-h-0 lg:order-1 lg:block">
        <div className="h-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur">
          <ChannelPanel />
        </div>
      </aside>

      <main className="order-1 min-w-0 space-y-6 lg:order-2">
        <VideoPlayer
          src={channel.streamUrl}
          title={channel.name}
          subtitle={now ? `${fmtTime(now.start)}–${fmtTime(now.stop)} · ${now.title}` : undefined}
        />

        {/* Сейчас / Далее */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/[0.07] p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-red-400">Сейчас</p>
            <p className="font-semibold text-white">{now?.title ?? '—'}</p>
            {now && <p className="mt-0.5 text-sm text-white/50">{fmtTime(now.start)} – {fmtTime(now.stop)}</p>}
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Далее</p>
            <p className="font-semibold text-white">{next?.title ?? '—'}</p>
            {next && <p className="mt-0.5 text-sm text-white/50">{fmtTime(next.start)} – {fmtTime(next.stop)}</p>}
          </div>
        </div>

        {/* Программа дня */}
        <section>
          <h2 className="mb-3 flex items-center gap-3 text-sm font-semibold uppercase tracking-wider text-white/40">
            Программа канала
            <span className="flex items-center gap-2 normal-case tracking-normal text-white/70">
              <ChannelLogo channel={channel} size="sm" />
              <span className="font-medium text-white">{channel.name}</span>
            </span>
          </h2>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            {restOfDay.map((p) => (
              <div
                key={p.id}
                className="flex items-baseline gap-4 border-b border-white/5 px-4 py-2.5 last:border-0 hover:bg-white/5"
              >
                <span className="w-12 shrink-0 text-sm tabular-nums text-white/40">{fmtTime(p.start)}</span>
                <span className="truncate text-sm text-white/90">{p.title}</span>
                {p.ageRating ? <span className="ml-auto shrink-0 text-xs text-white/30">{p.ageRating}+</span> : <span className="ml-auto" />}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
