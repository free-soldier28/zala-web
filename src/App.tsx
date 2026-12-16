import { MainLayout, useHashRoute } from './layouts/MainLayout'
import { PlayerPage } from './pages/PlayerPage'
import { EpgPage } from './pages/EpgPage'

export default function App() {
  const [route, navigate] = useHashRoute()
  return (
    <MainLayout route={route} navigate={navigate}>
      {route === 'epg' ? <EpgPage /> : <PlayerPage />}
    </MainLayout>
  )
}
