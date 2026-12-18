import { useEffect, useState } from 'react'
import { useT } from '../../i18n'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Кнопка «Установить приложение»: показывается, только если браузер готов ставить PWA. */
export function InstallPrompt() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches,
  )

  const t = useT()

  useEffect(() => {
    const onPrompt = (e: Event) => {
      // перехватываем баннер браузера и показываем свою кнопку
      e.preventDefault()
      setPrompt(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => { setInstalled(true); setPrompt(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!prompt || installed) return null

  return (
    <button
      onClick={async () => {
        await prompt.prompt()
        const choice = await prompt.userChoice
        if (choice.outcome === 'accepted') setInstalled(true)
        setPrompt(null)
      }}
      className="rounded-lg p-2 text-ink-3 transition hover:bg-surface-2 hover:text-ink-1"
      aria-label={t('installApp')}
      title={t('installApp')}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2">
        <path d="M12 3v11m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}
