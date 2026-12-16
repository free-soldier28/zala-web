import { useEffect, useState, type ReactNode } from 'react'

export type Route = 'player' | 'epg'

export function useHashRoute(): [Route, (r: Route) => void] {
  const parse = (): Route => (window.location.hash.startsWith('#/epg') ? 'epg' : 'player')
  const [route, setRoute] = useState<Route>(parse)
  useEffect(() => {
    const onHash = () => setRoute(parse())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = (r: Route) => { window.location.hash = r === 'epg' ? '#/epg' : '#/player' }
  return [route, navigate]
}

export function MainLayout({ route, navigate, children }: { route: Route; navigate: (r: Route) => void; children: ReactNode }) {
  const [dark, setDark] = useState(() => localStorage.getItem('zala-web.theme') !== 'light')

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('zala-web.theme', dark ? 'dark' : 'light')
  }, [dark])

  return (
    <div className="flex h-screen min-h-0 flex-col bg-[#0b0e14] text-white transition-colors">
      <header className="flex items-center gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
        <button onClick={() => navigate('player')} className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-red-500 to-rose-700 text-sm font-black shadow-lg shadow-red-600/30">
            Z
          </span>
          <span className="text-lg font-bold tracking-tight">
            ZALA<span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white/60">web</span>
          </span>
        </button>

        <nav className="ml-4 flex gap-1">
          {([['player', 'Телевидение'], ['epg', 'Программа']] as const).map(([r, label]) => (
            <button
              key={r}
              onClick={() => navigate(r)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                route === r ? 'bg-white/10 text-white' : 'text-white/50 hover:bg-white/5 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <button
          onClick={() => setDark(!dark)}
          className="ml-auto rounded-lg p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
          aria-label="Переключить тему"
        >
          {dark ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current"><path d="M12.3 2a10 10 0 1 0 9.7 12.3A8 8 0 0 1 12.3 2z" /></svg>
          )}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden p-4 sm:p-6">{children}</div>
    </div>
  )
}
