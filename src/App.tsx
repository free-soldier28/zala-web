import { MainLayout, useHashRoute } from './layouts/MainLayout'
import { PlayerPage } from './pages/PlayerPage'
import { EpgPage } from './pages/EpgPage'
import { TvProbe } from './tv/TvProbe'

export default function App() {
  const [route, navigate] = useHashRoute()

  if (route === 'tv-probe') return <TvProbe navigate={navigate} />

  return (
    <MainLayout route={route} navigate={navigate}>
      {route === 'epg' ? <EpgPage /> : <PlayerPage />}
    </MainLayout>
  )
}
