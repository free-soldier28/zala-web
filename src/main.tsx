import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { provisionControlFromLocation } from './remote/config'
import './index.css'

// ссылка вида ?control=https://...&token=... сохраняет настройки управления
provisionControlFromLocation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
