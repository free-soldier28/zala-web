import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { LANGS, useLang, useT } from '../i18n'
import { useTheme } from '../store/theme'
import { useTvMode } from './mode'

interface Props {
  open: boolean
  /** куда меню отдаёт свой разбор клавиш (императивный handle) */
  apiRef: MutableRefObject<{ handleKey(key: string): boolean } | null>
  /** показывается ли сейчас полный экран (для подписи пункта) */
  fullscreen?: boolean
  onToggleFullscreen(): void
  onOpenPairing?(): void
  onOpenUpdate?(): void
}

/**
 * Меню телевизионного режима: страница программы, язык, тема, полный экран,
 * проверка пульта, обычный интерфейс. Пункты листаются ↑↓, OK выбирает.
 */
export function TvMenu({ open, apiRef, fullscreen = false, onToggleFullscreen, onOpenPairing = () => {}, onOpenUpdate = () => {} }: Props) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const setLang = useLang((s) => s.setLang)
  const dark = useTheme((s) => s.dark)
  const toggleTheme = useTheme((s) => s.toggle)
  const setTvMode = useTvMode((s) => s.setMode)
  const [index, setIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  const items = [
    { id: 'epg', label: t('schedule'), run: () => { window.location.hash = '#/epg' } },
    {
      id: 'lang',
      label: `${t('language')}: ${LANGS.find((l) => l.code === lang)?.label ?? ''}`,
      run: () => setLang(LANGS[(LANGS.findIndex((l) => l.code === lang) + 1) % LANGS.length].code),
    },
    { id: 'theme', label: `${t('theme')}: ${dark ? t('themeDark') : t('themeLight')}`, run: toggleTheme },
    { id: 'fullscreen', label: fullscreen ? `${t('fullscreen')} ✓` : t('fullscreen'), run: onToggleFullscreen },
    { id: 'pairing', label: t('pairWithHa'), run: onOpenPairing },
    { id: 'update', label: t('updateMenu'), run: onOpenUpdate },
    { id: 'probe', label: t('remoteTest'), run: () => { window.location.hash = '#/tv-probe' } },
    { id: 'desktop', label: t('desktopUi'), run: () => { setTvMode('desktop'); window.location.hash = '#/player' } },
  ] as const

  // повторное открытие снова с первого пункта
  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  // курсор всегда виден
  useEffect(() => {
    if (!open) return
    rootRef.current?.children[index]?.scrollIntoView?.({ block: 'nearest' })
  }, [index, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (i + items.length - 1) % items.length) }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (i + 1) % items.length) }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); items[index].run() }
    }
    apiRef.current = {
      handleKey: (key: string) => {
        if (key === 'ArrowUp') { setIndex((i) => (i + items.length - 1) % items.length); return true }
        if (key === 'ArrowDown') { setIndex((i) => (i + 1) % items.length); return true }
        if (key === 'Enter' || key === ' ') { items[index].run(); return true }
        return false
      },
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      apiRef.current = null
    }
  }, [open, index]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null

  return (
    <div ref={rootRef} className="absolute right-[5%] top-[7%] z-30 min-w-[13em] rounded-[0.6em] bg-black/85 p-[0.5em] backdrop-blur-sm" role="menu">
      {items.map((item, i) => (
        <button
          key={item.id}
          role="menuitem"
          onClick={() => item.run()}
          className={`block w-full truncate rounded-[0.4em] px-[0.9em] py-[0.45em] text-left text-[1.15em] ${
            i === index ? 'bg-white font-semibold text-black ring-2 ring-white' : 'text-white/85'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
