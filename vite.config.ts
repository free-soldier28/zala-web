import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'ZALA Web',
        short_name: 'ZALA',
        description: 'Современный веб-плеер интерактивного телевидения ZALA',
        lang: 'ru',
        dir: 'ltr',
        // относительные пути — приложение живёт на /<repo>/ в GitHub Pages
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0c0f13',
        theme_color: '#0c0f13',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // оболочка приложения кэшируется целиком: запуск без сети тоже работает.
        // hls.js (600 КБ) в предзагрузку не берём — он нужен только для видео
        // и подтянется при первом включении канала
        globPatterns: ['**/*.{css,html,png,svg,woff2}', 'assets/index-*.js'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // логотипы каналов меняются редко
            urlPattern: /^https:\/\/fe\.svc\.ott\.zala\.by\/images\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'zala-logos',
              expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // каналы/программа: показываем кэш и обновляем в фоне
            urlPattern: /^https:\/\/fe\.svc\.ott\.zala\.by\/CacheClientJson\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'zala-api',
              expiration: { maxEntries: 300, maxAgeSeconds: 6 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // прямой эфир не кэшируем никогда
            urlPattern: /^https:\/\/mfe\.svc\.ott\.zala\.by\//,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  // Relative base so the build works on GitHub Pages project sites (/<repo>/)
  base: './',
  server: {
    port: 5180,
  },
})
