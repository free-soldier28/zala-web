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
