import type { Channel, Programme } from '../api'
import { fmtTime, useT } from '../i18n'

interface Props {
  channel: Channel
  now?: Programme
  next?: Programme
  /** задержка окончания: плашка висит после переключения канала и гаснет */
  ending?: boolean
}

/**
 * Плашка канала поверх видео: номер, логотип, название и что идёт сейчас.
 * Показывается на несколько секунд после переключения канала.
 */
export function InfoCard({ channel, now, next, ending = false }: Props) {
  const t = useT()

  return (
    <div
      className={`absolute left-[5%] top-[7%] max-w-[90%] rounded-[0.6rem] bg-black/75 p-[1.1em_1.4em] backdrop-blur-sm transition-opacity duration-500 ${
        ending ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex items-center gap-[0.8em]">
        {channel.logoUrl && (
          <img
            src={channel.logoUrl}
            alt=""
            className="h-[3.2em] w-[3.2em] shrink-0 object-contain"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        )}
        <span className="font-mono text-[1.1em] tabular-nums text-white/60">{channel.number}</span>
        <span className="text-[1.5em] font-bold leading-tight text-white">{channel.name}</span>
        {channel.hd && (
          <span className="rounded-[0.3em] bg-white/15 px-[0.45em] py-[0.1em] text-[0.8em] font-bold text-white">HD</span>
        )}
      </div>
      {now ? (
        <p className="mt-[0.45em] truncate text-[1.05em] text-white/85">
          <span className="font-mono tabular-nums text-white/55">{fmtTime(now.start)} </span>
          {now.title}
        </p>
      ) : (
        <p className="mt-[0.45em] text-[1.05em] text-white/50">{t('channels')}</p>
      )}
      {next && (
        <p className="mt-[0.15em] truncate text-[0.9em] text-white/55">
          {t('next')}: <span className="font-mono tabular-nums">{fmtTime(next.start)}</span> {next.title}
        </p>
      )}
    </div>
  )
}
