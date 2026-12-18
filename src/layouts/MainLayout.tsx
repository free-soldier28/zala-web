import { useEffect, useState, type ReactNode } from 'react'
import { useChannels } from '../store/channels'
import { useTheme } from '../store/theme'
import { InstallPrompt } from '../components/ui/InstallPrompt'
import { LangSwitch } from '../components/ui/LangSwitch'
import { useT } from '../i18n'
import { useTvMode } from '../tv/mode'

export type Route = 'player' | 'epg' | 'tv-probe'

const HASH: Record<Route, string> = { player: '#/player', epg: '#/epg', 'tv-probe': '#/tv-probe' }

export function useHashRoute(): [Route, (r: Route) => void] {
  const parse = (): Route => {
    const hash = window.location.hash
    if (hash.startsWith(HASH['tv-probe'])) return 'tv-probe'
    return hash.startsWith(HASH.epg) ? 'epg' : 'player'
  }
  const [route, setRoute] = useState<Route>(parse)
  useEffect(() => {
    const onHash = () => setRoute(parse())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = (r: Route) => { window.location.hash = HASH[r] }
  return [route, navigate]
}

export function MainLayout({ route, navigate, children }: { route: Route; navigate: (r: Route) => void; children: ReactNode }) {
  const dark = useTheme((s) => s.dark)
  const toggleTheme = useTheme((s) => s.toggle)
  const actualSource = useChannels((s) => s.actualSource)
  const t = useT()

  return (
    <div className="flex h-screen min-h-0 flex-col bg-surface text-ink-1">
      {/* на телефоне шапка узкая: шаги и отступы меньше, «Телевидение» — «ТВ» */}
      <header className="flex items-center gap-1 border-b border-surface-3 px-2.5 py-2 sm:gap-4 sm:px-6 sm:py-3">
        {/* логотип + подпись live под ним */}
        <button onClick={() => navigate('player')} className="group relative flex items-center gap-2">
          <span className="relative flex items-center">
            {/* дымка за всем словом */}
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-x-2 -inset-y-1 rounded-xl"
              style={{
                background: 'radial-gradient(70% 90% at 22% 50%, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.04) 45%, transparent 75%)',
                filter: 'blur(2px)',
              }}
            />
            {/* плитка — фон под Z, буквы идут одной строкой с равными зазорами */}
            <span className="absolute left-0 top-1/2 h-9 w-9 -translate-y-1/2 rounded-xl bg-gradient-to-b from-surface-2 to-surface-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_2px_8px_rgba(0,0,0,0.4)]" />
            <span className="relative flex items-baseline text-lg leading-none tracking-[0.02em]">
              <span className="grid h-9 w-9 shrink-0 place-items-center font-black text-ink-1">Z</span>
              <span className="font-medium text-ink-1">ala</span>
            </span>
          </span>

          {/* подпись под логотипом */}
          <span className="absolute -bottom-2 left-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.14em] text-ink-3">
            <span className={`h-1 w-1 rounded-full ${actualSource === 'real' ? 'bg-live' : 'bg-ink-3'}`} />
            {actualSource === 'real' ? 'live' : 'demo'}
          </span>
        </button>

        <nav className="flex gap-1 rounded-xl bg-surface-1 p-1 sm:ml-4">
          {([['player', 'tv', 'tvShort'], ['epg', 'schedule', 'schedule']] as const).map(([r, key, shortKey]) => (
            <button
              key={r}
              onClick={() => navigate(r)}
              className={`rounded-lg px-1.5 py-2 text-xs transition sm:px-3.5 sm:text-sm ${
                route === r ? 'bg-surface-2 font-semibold text-ink-1 shadow' : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              <span className="sm:hidden">{t(shortKey)}</span>
              <span className="hidden sm:inline">{t(key)}</span>
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <LangSwitch />
          <InstallPrompt />
          <button
            onClick={() => useTvMode.getState().setMode(useTvMode.getState().mode === 'tv' ? 'desktop' : 'tv')}
            className="rounded-lg p-2 text-ink-3 transition hover:bg-surface-2 hover:text-ink-1"
            aria-label={t('tvMode')}
            title={t('tvMode')}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2">
              <rect x="2" y="4" width="20" height="13" rx="2" />
              <path d="M8 21h8m-4-4v4" strokeLinecap="round" />
            </svg>
          </button>
          <button
            onClick={toggleTheme}
            className="rounded-lg p-2 text-ink-3 transition hover:bg-surface-2 hover:text-ink-1"
            aria-label={t('toggleTheme')}
          >
            {dark ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M12.3 2a10 10 0 1 0 9.7 12.3A8 8 0 0 1 12.3 2z" /></svg>
            )}
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6">{children}</div>
    </div>
  )
}
