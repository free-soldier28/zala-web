import { MainLayout, useHashRoute } from './layouts/MainLayout'
import { PlayerPage } from './pages/PlayerPage'
import { EpgPage } from './pages/EpgPage'
import { TvProbe } from './tv/TvProbe'
import { TvPlayer } from './tv/TvPlayer'
import { TvEpgPage } from './tv/TvEpgPage'
import { useTvEnabled } from './tv/mode'

export default function App() {
  const [route, navigate] = useHashRoute()
  const tvEnabled = useTvEnabled()

  if (route === 'tv-probe') return <TvProbe navigate={navigate} />

  if (tvEnabled) {
    return route === 'epg' ? <TvEpgPage /> : <TvPlayer />
  }

  return (
    <MainLayout route={route} navigate={navigate}>
      {route === 'epg' ? <EpgPage /> : <PlayerPage />}
    </MainLayout>
  )
}
