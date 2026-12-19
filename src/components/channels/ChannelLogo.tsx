import { useState } from 'react'
import type { Channel } from '../../api'

/** Нейтральные аватары каналов: один «материал», лёгкие тональные отличия. */
const AVATAR_TONES = [
  ['#39414d', '#282e38'],
  ['#463f33', '#332e26'],
  ['#32444a', '#243439'],
  ['#453539', '#33272a'],
  ['#3b463b', '#2c352c'],
  ['#40394e', '#302b3c'],
  ['#36444f', '#28323b'],
] as const

export function ChannelLogo({ channel, size = 'md' }: { channel: Channel; size?: 'sm' | 'md' | 'lg' }) {
  const sizeCls = size === 'sm' ? 'h-9 w-9 text-sm' : size === 'lg' ? 'h-14 w-14 text-xl' : 'h-11 w-11 text-base'
  const [failed, setFailed] = useState(false)
  const [from, to] = AVATAR_TONES[Number(channel.id.replace(/\D/g, '')) % AVATAR_TONES.length || 0]

  if (channel.logoUrl && !failed) {
    return (
      <span className={`${sizeCls} grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white/5`}>
        <img
          src={channel.logoUrl}
          alt={channel.name}
          loading="lazy"
          // логотипы каналов часто белые квадратные плитки — скругляем картинку
          // вместе с контейнером, иначе углы торчат за скруглённый фон
          className="h-full w-full rounded-[inherit] object-contain p-1"
          onError={() => setFailed(true)}
        />
      </span>
    )
  }

  return (
    <div
      className={`grid ${sizeCls} shrink-0 place-items-center rounded-xl font-bold text-ink-2`}
      style={{ background: `linear-gradient(150deg, #${from}, #${to})` }}
    >
      {channel.name.slice(0, 2).toUpperCase()}
    </div>
  )
}
