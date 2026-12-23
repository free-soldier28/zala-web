import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { LANGS, useLang, useT } from '../i18n'
import { useTheme } from '../store/theme'
import { isTvDevice, useTvMode } from './mode'

interface Props {
  open: boolean
  /** куда меню отдаёт свой разбор клавиш (императивный handle) */
  apiRef: MutableRefObject<{ handleKey(key: string): boolean } | null>
  /** показывается ли сейчас полный экран (для подписи пункта) */
  fullscreen?: boolean
  onToggleFullscreen(): void
  onOpenPairing?(): void
  onOpenUpdate?(): void
  /** полное закрытие приложения (только в нативной обёртке Android TV) */
  onExitApp?(): void
}

interface MenuItem {
  id: string
  label: string
  run(): void
}

/**
 * Меню телевизионного режима: страница программы, язык, тема, полный экран,
 * проверка пульта, закрытие приложения. На компьютере также доступен обычный
 * интерфейс. Пункты листаются ↑↓, OK выбирает.
 */
export function TvMenu({ open, apiRef, fullscreen = false, onToggleFullscreen, onOpenPairing = () => {}, onOpenUpdate = () => {}, onExitApp }: Props) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const setLang = useLang((s) => s.setLang)
  const dark = useTheme((s) => s.dark)
  const toggleTheme = useTheme((s) => s.toggle)
  const setTvMode = useTvMode((s) => s.setMode)
  const [index, setIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  // актуальный индекс для handleKey: нажатие должно видеть свежие label/run
  // (язык/тема), а не замыкание на момент открытия меню
  const indexRef = useRef(index)
  indexRef.current = index

  const items: MenuItem[] = [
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
  ]
  // на телевизоре обычный интерфейс не предлагаем: вернуться с пульта нельзя
  if (!isTvDevice()) {
    items.push({ id: 'desktop', label: t('desktopUi'), run: () => { setTvMode('desktop'); window.location.hash = '#/player' } })
  }
  if (onExitApp) items.push({ id: 'exit', label: t('exitApp'), run: onExitApp })

  const itemsRef = useRef<MenuItem[]>(items)
  itemsRef.current = items

  // повторное открытие снова с первого пункта
  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  // курсор всегда виден
  useEffect(() => {
    if (!open) return
    rootRef.current?.children[index]?.scrollIntoView?.({ block: 'nearest' })
  }, [index, open])

  // Клавиши меню разбирает общий обработчик TvPlayer (он же ведёт автоповтор
  // ↑↓ и навигацию по панелям) и вызывает apiRef.current.handleKey. Свой
  // window-listener здесь НЕ вешаем — иначе одно нажатие ↑↓ шагало бы на два
  // пункта (половина меню недоступна), а OK срабатывал бы дважды (язык/тема
  // перескакивали бы через состояние).
  useEffect(() => {
    if (!open) return
    apiRef.current = {
      handleKey: (key: string) => {
        const count = itemsRef.current.length
        if (key === 'ArrowUp') { setIndex((i) => (i + count - 1) % count); return true }
        if (key === 'ArrowDown') { setIndex((i) => (i + 1) % count); return true }
        if (key === 'Enter' || key === ' ') { itemsRef.current[indexRef.current]?.run(); return true }
        return false
      },
    }
    return () => {
      apiRef.current = null
    }
  }, [open, apiRef])

  if (!open) return null

  return (
    <div ref={rootRef} className="absolute right-[5%] top-[7%] z-30 min-w-[13em] rounded-[0.6em] border border-surface-3 bg-surface-1/95 p-[0.5em] backdrop-blur-sm" role="menu">
      {items.map((item, i) => (
        <button
          key={item.id}
          role="menuitem"
          onClick={() => item.run()}
          className={`block w-full truncate rounded-[0.4em] px-[0.9em] py-[0.45em] text-left text-[1.15em] ${
            i === index ? 'bg-ink-1 font-semibold text-surface ring-2 ring-ink-1' : 'text-ink-1/85'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
