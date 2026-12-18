import { useEffect, useRef, useState } from 'react'
import { LANGS, useLang, useT } from '../../i18n'

/** Переключатель языка интерфейса: RU / EN / BE. Выбор запоминается. */
export function LangSwitch() {
  const lang = useLang((s) => s.lang)
  const setLang = useLang((s) => s.setLang)
  const t = useT()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // закрываем меню по нажатию мимо и по Escape / «назад»
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Back') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0]

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`${t('language')}: ${current.name}`}
        title={t('language')}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-ink-3 transition hover:bg-surface-2 hover:text-ink-1"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
          <path d="M2 12h20" />
        </svg>
        <span className="text-xs font-bold tracking-wide">{current.label}</span>
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t('language')}
          className="absolute right-0 top-full z-50 mt-2 min-w-44 overflow-hidden rounded-xl border border-surface-3 bg-surface-1 py-1 shadow-xl"
        >
          {LANGS.map((l) => (
            <li key={l.code} role="option" aria-selected={l.code === lang}>
              <button
                onClick={() => { setLang(l.code); setOpen(false) }}
                className={`flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm transition hover:bg-surface-2 ${
                  l.code === lang ? 'font-semibold text-ink-1' : 'text-ink-2'
                }`}
              >
                {l.name}
                <span className="text-xs font-bold text-ink-3">{l.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
