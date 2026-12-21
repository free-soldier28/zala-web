# ZALA Web TV — нативная обёртка для Android TV

Минимальное приложение (один `Activity` + `WebView`), которое открывает
`https://free-soldier28.github.io/zala-web/` на весь экран: без адресной строки,
с иконкой и баннером в лончере Android TV. Нужно потому, что браузеры на ТВ
(например, Яндекс.Браузер ТВ) перехватывают D-pad и не отдают клавиши странице;
здесь `dispatchKeyEvent` сам превращает кнопки пульта в `keydown`-события
(`ArrowUp/Down/Left/Right`, `Enter`, `Escape`, `ContextMenu`, медиа-кнопки),
которые понимает ТВ-интерфейс (`src/tv/`).

## Сборка

Сборка идёт без Gradle — только Android SDK (build-tools 35 + platform android-34)
и JDK 21:

```bash
bash android/build.sh /opt/android-sdk
# → android/build/zala-web-tv.apk
```

В CI (`.github/workflows/android.yml`) APK собирается **только при изменениях в
`android/`** или вручную (`workflow_dispatch`). Изменения веба выкатываются
workflow `deploy.yml` на GitHub Pages, и уже установленное приложение подхватывает
их само — пересобирать APK под каждую правку интерфейса не нужно.

## Подпись и релиз

Чтобы APK ставился обновлением поверх предыдущего, ключ подписи должен быть один
и тот же. Keystore (base64), пароль и алиас лежат в секретах репозитория:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_ALIAS` (`zala`).
Workflow подписывает сборку этим ключом и выкладывает файл в релиз
`tv-apk` (страница релиза — `releases/tag/tv-apk`), `versionCode` растёт
с каждым запуском (`github.run_number`).

Локальная сборка с тем же ключом:

```bash
KEYSTORE=/path/release.keystore KS_PASS=... KS_ALIAS=zala \
VERSION_CODE=100 VERSION_NAME=1.0.100 bash android/build.sh /opt/android-sdk
```

## Установка на телевизор

```bash
C:\adb\adb.exe install -r android/build/zala-web-tv.apk
```

Адрес по умолчанию — Pages. Для отладки на локальном dev-сервере его можно
переопределить, не пересобирая APK:

```bash
C:\adb\adb.exe shell am start -n ru.zalaweb.tv/.MainActivity -e url "http://<IP-ПК>:5181/"
```

## Локальное управление и сопряжение с Home Assistant

В APK встроен локальный сервер управления для аддона **ZALA Control**:

- HTTP на порту `8788` (если занят — свободный, он сообщается в `/info` и UDP-ответе):
  - `GET /info` — идентификатор/имя ТВ, порт, открыто ли окно сопряжения;
  - `POST /pair` — проверка временного кода с экрана ТВ и сохранение постоянного токена, сгенерированного аддоном;
  - `GET /state`, `GET /catalog`, `POST /command`, `POST /unpair` — только с `Authorization: Bearer <постоянный токен>`;
- UDP-ответчик на порту `8789` отвечает на пакет `ZALA_DISCOVER_V1` (поиск ТВ аддоном в локальной сети);
- JS-мост `window.ZalaNative` (`setPairingCode`, `clearPairingCode`, `isPaired`, `reportState`, `reportCatalog`) связывает веб-плеер (`src/remote/`) с нативным сервером.

Сценарий: в ТВ-меню открой **«Сопряжение с HA»** → на экране появится временный 6-значный код (окно открыто — код активен, максимум 10 минут) → в панели аддона в Home Assistant найди ТВ и введи код → аддон сгенерирует постоянный токен, отправит его на ТВ и сохранит у себя → окно покажет «Подключено». Команды Алисы/панели аддона приходят на `/command` и передаются в веб-плеер через `window.__zalaRemoteCommand`.

Для обычного браузера без APK остаётся fallback: плеер сам подключается к API по SSE по ссылке `?control=https://...&token=<tv-токен>`.

## Обновление APK из меню телевизора

Workflow `.github/workflows/android.yml` кладёт в релиз `tv-apk` файл `version.json` (`versionCode`, `versionName`, `commit`, `builtAt`, `apkUrl`) рядом с `zala-web-tv.apk`. В ТВ-меню пункт **«Обновление»**:

- показывает установленную версию;
- проверяет `version.json` на GitHub и сравнивает `versionCode` с установленным;
- если доступна новая версия — по **OK** скачивает APK через `DownloadManager` и открывает системный установщик Android TV (обычному приложению тихая установка недоступна; при первом обновлении нужно разрешить «Установка неизвестных приложений» для ZALA Web TV — окно само откроет нужный экран настроек).

Ручной запуск workflow возможен с любой ветки, но публикует APK в тот же релиз `tv-apk` (для веток, кроме `main`, это стоит учитывать — релиз будет указывать на коммит ветки).

