# ZALA Web

Современная веб-версия IPTV-плеера в стиле сервиса «ЗALA» (Белтелеком) — тёмная тема, EPG-сетка, кастомный плеер.

## Статус

**Этап 1** — полностью рабочий фронтенд на мок-данных:
- ~30 каналов с категориями, поиск и избранное (localStorage)
- Плеер HLS (hls.js) с кастомными контролами и хоткеями (`Space`, `←/→`, `M`, `F`)
- Программа передач на 7 дней с индикатором «сейчас»
- Демо-HLS потоки (Mux/Apple test streams)

**Этап 2** (план) — подключение реального API портала ZALA (`itvepgNNN.tv.zala.by`, `portal.jsp`). Точка замены: `src/api/index.ts` (интерфейс `IZalaApi`).

## Запуск

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # dist/
```

## GitHub Pages

- `vite.config.ts` использует `base: './'` — сборка работает из подкаталога.
- Роутинг на хэшах (`#/epg`) — без 404 при обновлении страницы.
- Workflow `.github/workflows/deploy.yml`: push в `main` → билд → Pages.
  В настройках репозитория: **Settings → Pages → Source: GitHub Actions**.

## Стек

React 18 · Vite 6 · TypeScript · Tailwind CSS 4 · zustand · hls.js
