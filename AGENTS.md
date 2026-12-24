# AGENTS.md — правила для агентов

## Отчёты о прогрессе

Во время любой длительной задачи (несколько шагов, правки, тесты, деплой)
агент обязан примерно каждые пару минут отчитываться пользователю прямо в
чате о том, что уже сделано, с какими проблемами столкнулся и что осталось
сделать. Не ждать завершения всей задачи, чтобы сообщить о статусе.

## Версионирование Android TV APK (релиз `tv-apk`)

Версия APK задаётся **только в CI** workflow `.github/workflows/android.yml`:

- `versionCode = github.run_number` (растёт на 1 с каждым запуском workflow);
- `versionName = 1.0.<github.run_number>`;
- `android/build.sh` прокидывает их в APK через `aapt2 link --replace-version`
  (переменные `VERSION_CODE` / `VERSION_NAME`), в `android/AndroidManifest.xml`
  версию вручную не править;
- шаг `Verify APK version` проверяет, что в собранном APK реально лежат
  ожидаемые `versionCode`/`versionName`.

### Когда версия меняется (обязательно)

Любое изменение в нативной обёртке — **`android/**`** (Java, `AndroidManifest.xml`,
`build.sh`, ресурсы) или в **`.github/workflows/android.yml`** — требует пересборки
APK и публикации новой версии в релиз `tv-apk`.

После коммита/пуша обязательно запустить workflow и дождаться `success`:

```bash
gh workflow run android.yml --ref <branch>
gh run list --workflow=android.yml --limit 1
```

Для веток, кроме `main`, workflow сам не стартует (`on.push.branches: [main]`) —
только ручной `workflow_dispatch`. Не забывать про это перед завершением задачи.

### Когда версия НЕ меняется

Изменения только веб-части (`src/**`, `index.html`, `public/**`, `vite.config.ts`,
`package.json` без нативной части) — APK не пересобираем. Они уезжают на GitHub
Pages через `deploy.yml` (для не-`main` — `gh workflow run deploy.yml --ref <branch>`),
а установленное на ТВ приложение подтягивает веб само (service worker / `autoUpdate`).

Если менялись и веб, и `android/**` — выполняем оба деплоя (Pages + APK).

### Проверка после релиза APK

- `version.json` в релизе обновился и указывает на нужный коммит:
  `https://github.com/free-soldier28/zala-web/releases/download/tv-apk/version.json`
  (`versionCode`, `versionName`, `commit`, `builtAt`);
- `android.yml` зелёный, включая шаг `Verify APK version`;
- при необходимости — установить APK на ТВ (`adb install -r`) и проверить
  в ТВ-меню пункт «Обновление» (должен показать установленную версию).
- Каждый запуск `android.yml` увеличивает версию (это нормально); нельзя
  пропускать запуск после правок `android/**`.
