import type { Channel, Programme } from '../api'
import { useT } from '../i18n'

interface Props {
  channel: Channel
  now?: Programme
  /** задержка окончания: полоска висит после переключения канала и гаснет */
  ending?: boolean
}

/**
 * Полоска канала поверх видео. Название передачи — у левого края,
 * значок и название канала — в правом верхнем углу. Под текстом —
 * дымчатая тёмная подложка с размытием, чтобы надписи читались
 * на любом кадре; книзу подложка плавно тает.
 */
export function InfoCard({ channel, now, ending = false }: Props) {
  const t = useT()

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 top-0 transition-opacity duration-500 ${
        ending ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* дымчатый тёмный фон: затемнение + размытие, растворяется книзу */}
      <div
        className="absolute inset-0 bg-gradient-to-b from-black/90 via-black/65 to-transparent backdrop-blur-[3px]"
        style={{
          maskImage: 'linear-gradient(to bottom, #000 60%, transparent)',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 60%, transparent)',
        }}
        aria-hidden
      />

      <div className="relative flex items-center justify-between gap-[1.2em] px-[4%] pb-[1.1em] pt-[1.8%]">
        {/* что идёт — слева с тем же отступом, что и логотип от правого края;
            время — на нижнем таймлайне */}
        <span className="min-w-0 truncate text-[1.05em] leading-none text-white/90">
          {now ? now.title : t('channels')}
        </span>

        {/* канал — правый верхний угол: название, затем логотип у самого края */}
        <span className="flex shrink-0 items-center gap-[0.5em]">
          {/* название; HD висит под его правым краем — конец названия прижат
              к фиксированному логотипу, поэтому метка стоит на одном месте */}
          <span className="relative text-[1.15em] font-bold leading-none text-white">
            {channel.name}
            {channel.hd && (
              <span className="absolute right-0 top-full mt-[0.27em] rounded-[0.25em] bg-white/15 px-[0.45em] py-[0.12em] text-[0.6em] font-bold leading-none text-white">
                HD
              </span>
            )}
          </span>
          {/* логотип одного размера; номер висит под ним и не раздвигает строку,
              поэтому название и левый текст стоят по центру логотипа */}
          <span className="relative flex h-[1.6em] w-[1.6em] shrink-0 items-center justify-center">
            {channel.logoUrl && (
              <img
                src={channel.logoUrl}
                alt=""
                className="h-full w-full object-contain"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
            )}
            <span className="absolute left-1/2 top-full mt-[0.1em] -translate-x-1/2 font-mono text-[0.7em] leading-none tabular-nums text-white/60">
              {channel.number}
            </span>
          </span>
        </span>
      </div>
    </div>
  )
}
