import { MainLayout, useHashRoute } from './layouts/MainLayout'
import { PlayerPage } from './pages/PlayerPage'
import { EpgPage } from './pages/EpgPage'
import { TvProbe } from './tv/TvProbe'
import { TvPlayer } from './tv/TvPlayer'
import { TvEpgPage } from './tv/TvEpgPage'
import { useTvEnabled } from './tv/mode'
import { TvRemoteControl } from './remote/TvRemoteControl'

export default function App() {
  const [route, navigate] = useHashRoute()
  const tvEnabled = useTvEnabled()

  // Управление с Алисы/API подключается один раз на весь телевизионный интерфейс
  // и не зависит от маршрута: пока плеер на экране, команды исполняет он сам,
  // на странице программы — подключение с запасными обработчиками
  const remote = tvEnabled ? <TvRemoteControl route={route} navigate={navigate} /> : null

  if (route === 'tv-probe') {
    return (
      <>
        <TvProbe navigate={navigate} />
        {remote}
      </>
    )
  }

  if (tvEnabled) {
    return (
      <>
        {route === 'epg' ? <TvEpgPage /> : <TvPlayer />}
        {remote}
      </>
    )
  }

  return (
    <MainLayout route={route} navigate={navigate}>
      {route === 'epg' ? <EpgPage /> : <PlayerPage />}
    </MainLayout>
  )
}
