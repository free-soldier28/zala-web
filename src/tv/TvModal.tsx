import type { ReactNode } from 'react'

interface Props {
  label: string
  /** статические Tailwind-классы панели (ширина/отступы/скругление) */
  className?: string
  children: ReactNode
}

/** Общая оболочка модальных окон ТВ-интерфейса. */
export function TvModal({ label, className = 'max-w-[24em] rounded-[0.7em] p-[1.4em]', children }: Props) {
  return (
    <div
      className="absolute inset-0 z-50 grid place-items-center bg-black/80 p-[2em] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className={`w-full border border-surface-3 bg-surface-1 text-ink-1 shadow-2xl ${className}`}>

        {children}
      </div>
    </div>
  )
}
