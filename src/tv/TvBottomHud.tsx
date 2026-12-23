import type { ReactNode } from 'react'

interface Props {
  /** показывать ли нижнюю полосу (плашка канала или открытая панель) */
  visible: boolean
  /** плавное затухание одновременно с верхней плашкой */
  ending: boolean
  /** таймлайн передачи — только на чистом видео */
  timeline?: ReactNode
  hint: string
}

/**
 * Нижняя полоса поверх видео. Не участвует в потоке раскладки: картинка
 * всегда занимает весь экран и не сжимается, когда появляется подсказка,
 * таймлайн или панель управления.
 */
export function TvBottomHud({ visible, ending, timeline, hint }: Props) {
  if (!visible) return null
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col transition-opacity duration-500 ${
        ending ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {timeline && (
        <div className="bg-gradient-to-t from-surface/90 via-surface/50 to-transparent px-[4%] pb-[0.5em] pt-[1.8em]">
          {timeline}
        </div>
      )}
      <p className="select-none bg-surface px-[4%] py-[0.35em] text-center text-[0.9em] text-ink-3">{hint}</p>
    </div>
  )
}
