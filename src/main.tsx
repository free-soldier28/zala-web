import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { provisionControlFromLocation } from './remote/config'
import { setupPwaUpdates } from './pwa'
import './index.css'

// ссылка вида ?control=https://...&token=... сохраняет настройки управления
provisionControlFromLocation()

// регистрируем SW сами: при обновлении страница сама перезагрузится на новый бандл
setupPwaUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
