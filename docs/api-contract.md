# ZALA API — контракт (реверс 2026-12-16)

## 1. OTT API (современный, CORS `*`) — основной путь

База: `https://fe.svc.ott.zala.by/`

```js
sdpURLJson               = https://fe.svc.ott.zala.by/spine/services/json4/
cacheClientURLJson       = https://fe.svc.ott.zala.by/CacheClientJson/json/
cacheClientSimpleURLJson = https://fe.svc.ott.zala.by/CacheClientJson/simple/json/
videoServerUrl           = http://fe.svc.ott.zala.by/hls/
```

Сервер: `X-SML-SDPVersion: 4.8.0.12.22.1`, `X-SML-Platform: bt` (SmartLabs SDP).
**CORS: `Access-Control-Allow-Origin: *`** → запросы можно делать прямо из браузера, прокси не нужен.

### Авторизация
`GET sdpURLJson + ServiceAccount/web_authorize?login=<LOGIN>&password=<PASS>&appVersion=<ver>&deviceType=WEB`
→ `rows[0]`: `state` (`ACTIVE`), `sessionId`, `serviceAccountNumber`, `locationId`, `resourceId`.

### Каналы
`GET cacheClientURLJson + ChannelPackage/list_channels?channelPackageId=<id>&locationId=<locationId>&from=0&to=9999`
Список пакетов каналов приходит в `ServiceAccount/list_services` / `ProductOffer/list_services_terminal`.

### EPG
`GET cacheClientURLJson + EPG/get_by_Chnnl?channelId=<id>&locationId=<locationId>&day=<YYYYMMDD>&from=0&to=9999`
(для «сейчас/далее»: `startUnixDt=<unix_sec>&from=0&to=20`)
→ `epg_list[]` (программа: время, название, описание, жанр, возраст).
Диапазон архива: `window.previousDays=2`, `forwardDays=2`.

### Прочее (найдено в бандле)
- `Profile/setFavouriteChannel`, `Profile/getFavouriteChannel` — избранное на сервере
- `TstvChannelPackage/list_channels_ext` — архив/Timeshift
- `PauseLifeChannelPackage/list_channels_ext` — пауза эфира
- `WebPortal/npvr_create`, `RecordedProgram/list_by_acc` — записи (NPVR)
- `MetaContent/*` — видеотека
- `ott/get_network_config`, `ott/link_to_group` — привязка устройств
- `ServiceAccount/checkSession` — проверка сессии

## 2. Старый JSP-портал (STB-legacy, CORS нет)

Хост: `https://itvepgNNN.tv.zala.by` (напр. 174), UI `frame1257`, SDK `frame1258`.
Требует SSO-токен от клиентского плагина (`Authentication.CTCGetConfig("UserToken")`) → из обычного браузера напрямую не работает, только внутри авторизованной страницы.

### Эндпоинты
- `frame1258/sdk_getchannellist.jsp?columncode=0803&mediaservice=3&ordertype=4&pageno=1&numperpage=500`
  → JSON: 137 каналов: `channelcode, channelname, telecomcode, mixno, columncode, posterimage, prevuename, begintime, endtime, timeshiftenable...`
- `frame1257/action/get_channel_data.jsp?columnid=0803`
  → компактный список: `id, name (urlencoded), mixno, logo, definition (HD), tvodenable...`
- `frame1258/sdk_getchannelprevue.jsp?channelcode=<id>` → 4 ближайшие программы (полный EPG не отдаёт)
- `frame1258/sdk_gettvplayurl.jsp?channelcode=<id>&columncode=0803&mediaservice=2&authid=&urlredirect=1&definition=0&playtype=0`
  → `{playurl, httpsplayurl}` — ZTE HLS:
  `https://itvNNNNNN.tv.zala.by:6430/cpsp777/2/<videoid>/index.m3u8?AuthInfo=<token>&IASHttpSessionId=<id>...`
  **CORS на потоке: разрешён** (`Access-Control-Allow-Origin: *`), hls.js играет напрямую.
- `frame1258/sdk_getepgdate.jsp`, `sdk_getuserdata.jsp`, `sdk_getsubscribechannel.jsp`, `sdk_getbalance.jsp`
- Логин (legacy): `action/get_logincheck.jsp` (AES-ECB пароль, ключ `012345678901234567890123`) →
  `action/get_pclogin.jsp` (DES) → SSO `platform/ssorequest.jsp`.

## 3. Плеер
Демо-потоки для моков: Mux/Apple test-streams.
Реальные: ZTE HLS (legacy) или assets из OTT `list_channels` (проверяется).

## Вывод по архитектуре
- Реальный режим делаем на **OTT API** (`fe.svc.ott.zala.by`): CORS открыт, чистый JSON, логин по логину/паролю.
- Прокси не требуется. Мок остаётся fallback для GitHub Pages.
