import type { Channel } from '../../api'

export function ChannelLogo({ channel, size = 'md' }: { channel: Channel; size?: 'sm' | 'md' | 'lg' }) {
  const sizeCls = size === 'sm' ? 'h-9 w-9 text-sm' : size === 'lg' ? 'h-14 w-14 text-xl' : 'h-11 w-11 text-base'
  const c = channel.colorSeed
  return (
    <div
      className={`grid ${sizeCls} shrink-0 place-items-center rounded-xl font-bold text-white/90 shadow-inner`}
      style={{ background: `linear-gradient(135deg, #${c}, #${c}b3)` }}
    >
      {channel.name.slice(0, 2).toUpperCase()}
    </div>
  )
}
