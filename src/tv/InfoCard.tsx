import type { Channel, Programme } from '../api'
import { fmtTime, useT } from '../i18n'

interface Props {
  channel: Channel
  now?: Programme
  /** задержка окончания: полоска висит после переключения канала и гаснет */
  ending?: boolean
}

/**
 * Полоска канала поверх видео. Время и передача — в чёрной полосе сверху
 * (letterbox видео), значок и название канала — в правом верхнем углу.
 * Лёгкий градиент сверху держит текст читаемым и без полосы.
 */
export function InfoCard({ channel, now, ending = false }: Props) {
  const t = useT()

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-[1.2em] bg-gradient-to-b from-black/80 via-black/40 to-transparent px-[4%] pb-[1em] pt-[1%] transition-opacity duration-500 ${
        ending ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* что идёт — в полоске сверху */}
      <span className="min-w-0 truncate text-[1.05em] text-white/90">
        {now ? (
          <>
            <span className="font-mono tabular-nums text-white/60">
              {fmtTime(now.start)}–{fmtTime(now.stop)}{' '}
            </span>
            {now.title}
          </>
        ) : (
          t('channels')
        )}
      </span>

      {/* канал — правый верхний угол */}
      <span className="flex shrink-0 items-center gap-[0.5em]">
        {/* логотип, под ним — номер канала */}
        <span className="flex flex-col items-center leading-none">
          {channel.logoUrl && (
            <img
              src={channel.logoUrl}
              alt=""
              className="h-[1.5em] w-[1.5em] object-contain"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
          )}
          <span className="mt-[0.1em] font-mono text-[0.75em] tabular-nums text-white/60">{channel.number}</span>
        </span>
        <span className="text-[1.15em] font-bold leading-tight text-white">{channel.name}</span>
        {channel.hd && (
          <span className="rounded-[0.3em] bg-white/15 px-[0.4em] py-[0.05em] text-[0.75em] font-bold text-white">HD</span>
        )}
      </span>
    </div>
  )
}
