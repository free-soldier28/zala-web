import { useCallback } from 'react'
import { create } from 'zustand'

/** Язык интерфейса. Он же уходит в OTT API параметром lang: от него зависят
 *  названия категорий, жанры и названия передач. Английской программы у ZALA
 *  нет — с lang=ENG приходят русские названия, как и с lang=RUS. */
export type Lang = 'ru' | 'en' | 'be'

const LS_KEY = 'zala-web.lang'

export const LANGS: Array<{ code: Lang; label: string; name: string }> = [
  { code: 'ru', label: 'RU', name: 'Русский' },
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'be', label: 'BE', name: 'Беларуская' },
]

/** Параметр lang для запросов к OTT API. */
export const API_LANG: Record<Lang, string> = { ru: 'RUS', en: 'ENG', be: 'BEL' }

// названия дней и месяцев ведём сами, а не через Intl: в Chromium (телефон,
// телевизор) белорусской локали нет — дата выводилась бы по-английски
const WEEKDAYS: Record<Lang, string[]> = {
  ru: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  be: ['нд', 'пн', 'аў', 'ср', 'чц', 'пт', 'сб'],
}
// месяц — в родительном падеже: «21 дек.», «21 снеж.»
const MONTHS: Record<Lang, string[]> = {
  ru: ['янв.', 'февр.', 'марта', 'апр.', 'мая', 'июня', 'июля', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  be: ['студз.', 'лют.', 'сак.', 'крас.', 'трав.', 'чэрв.', 'ліп.', 'жн.', 'вер.', 'кастр.', 'лістап.', 'снеж.'],
}

const ru = {
  tv: 'Телевидение',
  /** вкладка «Телевидение» на узких экранах */
  tvShort: 'ТВ',
  schedule: 'Программа',
  language: 'Язык',
  toggleTheme: 'Переключить тему',
  installApp: 'Установить приложение',

  all: 'Все',
  favorites: 'Избранное',
  searchChannels: 'Поиск каналов…',
  showMore: 'Ещё',
  showLess: 'Свернуть',
  nothingFound: 'Ничего не найдено',
  addToFavorites: 'В избранное',
  removeFromFavorites: 'Убрать из избранного',
  onNow: 'идёт сейчас',

  loadingChannels: 'Загрузка каналов…',
  channelList: 'Список каналов',
  closeChannelList: 'Закрыть список каналов',
  loadingSchedule: 'Загрузка программы…',
  channels: 'Каналы',
  addFavorite: 'Добавить в избранное',
  now: 'Сейчас',
  next: 'Далее',
  channelSchedule: 'Программа канала',
  scheduleUnavailable: 'Программа недоступна',
  fromStart: 'С начала',
  general: 'Общие',

  today: 'Сегодня',
  tomorrow: 'Завтра',

  enableSound: 'Включить звук',
  soundBlockedTv: 'Звук выключен — нажмите любую кнопку пульта',
  streamUnavailable: 'Поток недоступен',
  streamUnavailableHint: 'Демо-поток не отвечает. Попробуйте другой канал.',
  positionInProgramme: 'Позиция в передаче',
  fromProgrammeStart: 'С начала передачи',
  back60: 'Назад на 60 секунд',
  forward60: 'Вперёд на 60 секунд',
  live: 'Прямой эфир',
  archive: 'Архив',
  goLive: 'В эфир',
  backToLive: 'Вернуться к прямому эфиру',
  pause: 'Пауза',
  play: 'Играть',
  sound: 'Звук',
  volume: 'Громкость',
  castToTv: 'Транслировать на телевизор',
  castingToTv: 'Трансляция на телевизор',
  castingInProgress: 'Идёт трансляция на телевизор',
  onTv: 'На ТВ',
  fullscreen: 'Полный экран',

  // ── телевизионный интерфейс (управление с пульта) ──
  tvMode: 'Интерфейс для телевизора',
  on: 'вкл',
  off: 'выкл',
  desktopUi: 'Обычный интерфейс',
  enableTvUi: 'Интерфейс под пульт',
  remoteTest: 'Проверка пульта',
  pairWithHa: 'Сопряжение с HA',
  pairingTitle: 'Сопряжение с Home Assistant',
  pairingCodeLabel: 'Временный код',
  pairingHint: 'Введите код в аддоне ZALA Control (Home Assistant). Пока окно открыто, аддон найдёт телевизор в сети и подключится.',
  pairingWaiting: 'Ожидание подключения…',
  pairingConnected: 'Подключено ✓',
  pairingNoNative: 'Сопряжение по коду работает в Android TV приложении ZALA TV. В браузере используйте ссылку с токеном.',
  pairingClose: 'OK или «назад» — закрыть',
  updateMenu: 'Обновление',
  updateTitle: 'Обновление приложения',
  updateCurrent: 'Установлена версия',
  updateChecking: 'Проверяю обновления…',
  updateLatest: 'Установлена последняя версия',
  updateAvailable: 'Доступно обновление',
  updateDownloading: 'Загрузка обновления…',
  updateInstalling: 'Открываю установщик…',
  updatePermission: 'Разрешите установку приложений для ZALA TV в настройках и нажмите OK ещё раз.',
  updateError: 'Не удалось проверить обновления',
  updateNoNative: 'Обновление APK доступно в Android TV приложении ZALA TV.',
  updateInstallHint: 'OK — установить',
  exitApp: 'Закрыть приложение',
  exitConfirmTitle: 'Закрыть приложение?',
  exitConfirmText: 'Трансляция остановится. Управление с пульта и Home Assistant будет недоступно до следующего запуска.',
  exitConfirmCancel: 'Отмена',
  exitConfirmOk: 'Закрыть',
  backToPlayer: 'Вернуться к просмотру',
  controls: 'Панель управления',
  menu: 'Меню',
  watch: 'Смотреть',
  mute: 'Выключить звук',
  yesterday: 'Вчера',
  theme: 'Тема',
  themeDark: 'тёмная',
  themeLight: 'светлая',

  // подсказки внизу экрана — какие кнопки что делают в текущей зоне
  hintVideo: '↑↓ — переключить канал · ←→ — перемотка · OK — панель · «назад» — список каналов',
  hintControls: '←→ — кнопки · OK — выбрать · ↑↓ — канал · «назад» — скрыть',
  hintChannels: '↑↓ — канал · → — программы · OK — включить · ← — категории · «назад» — закрыть',
  hintSchedule: '↑↓ — передача · OK — смотреть · ← или «назад» — к каналам',
  hintCategories: '↑↓ — категория · OK — выбрать · → — каналы · «назад» — закрыть',
  hintProgramme: '↑↓ — передача · ←→ — день · OK — смотреть · «назад» — закрыть',
  hintMenu: '↑↓ — пункт · OK — выбрать · «назад» — закрыть',
  hintEpg: '↑↓ — канал · ←→ — время · OK — смотреть · с первой строки ↑ — дни · «назад» — к просмотру',

  // диагностическая страница
  probeTitle: 'Проверка пульта и экрана',
  probeKeys: 'Нажимайте кнопки пульта — их коды появятся здесь',
  probeFocus: 'Фокус в странице',
  probeExitHint: 'Удерживайте «назад» 3 секунды — вернуться к просмотру',
}

export const messages = {
  ru,
  en: {
    tv: 'TV',
    tvShort: 'TV',
    schedule: 'Guide',
    language: 'Language',
    toggleTheme: 'Toggle theme',
    installApp: 'Install app',

    all: 'All',
    favorites: 'Favorites',
    searchChannels: 'Search channels…',
    showMore: 'More',
    showLess: 'Less',
    nothingFound: 'Nothing found',
    addToFavorites: 'Add to favorites',
    removeFromFavorites: 'Remove from favorites',
    onNow: 'on now',

    loadingChannels: 'Loading channels…',
    channelList: 'Channel list',
    closeChannelList: 'Close channel list',
    loadingSchedule: 'Loading schedule…',
    channels: 'Channels',
    addFavorite: 'Add to favorites',
    now: 'Now',
    next: 'Next',
    channelSchedule: 'Channel schedule',
    scheduleUnavailable: 'No schedule available',
    fromStart: 'From start',
    general: 'General',

    today: 'Today',
    tomorrow: 'Tomorrow',

    enableSound: 'Enable sound',
    soundBlockedTv: 'Sound is off — press any remote button',
    streamUnavailable: 'Stream unavailable',
    streamUnavailableHint: 'The stream is not responding. Try another channel.',
    positionInProgramme: 'Position in programme',
    fromProgrammeStart: 'From the start',
    back60: 'Back 60 seconds',
    forward60: 'Forward 60 seconds',
    live: 'Live',
    archive: 'Archive',
    goLive: 'Go live',
    backToLive: 'Back to live',
    pause: 'Pause',
    play: 'Play',
    sound: 'Sound',
    volume: 'Volume',
    castToTv: 'Cast to TV',
    castingToTv: 'Casting to TV',
    castingInProgress: 'Casting to TV',
    onTv: 'On TV',
    fullscreen: 'Fullscreen',

    tvMode: 'TV interface',
    on: 'on',
    off: 'off',
    desktopUi: 'Standard interface',
    enableTvUi: 'Remote-friendly interface',
    remoteTest: 'Remote test',
    pairWithHa: 'Pair with HA',
    pairingTitle: 'Pair with Home Assistant',
    pairingCodeLabel: 'Temporary code',
    pairingHint: 'Enter this code in the ZALA Control add-on in Home Assistant. While this window is open, the add-on discovers the TV and connects.',
    pairingWaiting: 'Waiting for connection…',
    pairingConnected: 'Connected ✓',
    pairingNoNative: 'Code pairing works in the ZALA TV Android TV app. In a browser use the token link instead.',
    pairingClose: 'OK or Back — close',
    updateMenu: 'Update',
    updateTitle: 'App update',
    updateCurrent: 'Installed version',
    updateChecking: 'Checking for updates…',
    updateLatest: 'Latest version is installed',
    updateAvailable: 'Update available',
    updateDownloading: 'Downloading update…',
    updateInstalling: 'Opening installer…',
    updatePermission: 'Allow app installs for ZALA TV in settings, then press OK again.',
    updateError: 'Could not check for updates',
    updateNoNative: 'APK updates are available in the ZALA TV Android TV app.',
    updateInstallHint: 'OK — install',
    exitApp: 'Close app',
    exitConfirmTitle: 'Close app?',
    exitConfirmText: 'Playback will stop. Remote and Home Assistant control will be unavailable until the next launch.',
    exitConfirmCancel: 'Cancel',
    exitConfirmOk: 'Close',
    backToPlayer: 'Back to player',
    controls: 'Control bar',
    menu: 'Menu',
    watch: 'Watch',
    mute: 'Mute',
    yesterday: 'Yesterday',
    theme: 'Theme',
    themeDark: 'dark',
    themeLight: 'light',

    hintVideo: '↑↓ — change channel · ←→ — rewind · OK — control bar · back — channel list',
    hintControls: '←→ — buttons · OK — select · ↑↓ — channel · back — hide',
    hintChannels: '↑↓ — channel · → — guide · OK — watch · ← — categories · back — close',
    hintSchedule: '↑↓ — programme · OK — watch · ← or back — channels',
    hintCategories: '↑↓ — category · OK — select · → — channels · back — close',
    hintProgramme: '↑↓ — programme · ←→ — day · OK — watch · back — close',
    hintMenu: '↑↓ — item · OK — select · back — close',
    hintEpg: '↑↓ — channel · ←→ — time · OK — watch · ↑ on the first row — days · back — to player',

    probeTitle: 'Remote & screen test',
    probeKeys: 'Press remote buttons — their codes appear here',
    probeFocus: 'Page focus',
    probeExitHint: 'Hold «back» for 3 seconds to return to player',
  } satisfies typeof ru,
  be: {
    tv: 'Тэлебачанне',
    tvShort: 'ТБ',
    schedule: 'Праграма',
    language: 'Мова',
    toggleTheme: 'Пераключыць тэму',
    installApp: 'Устанавіць прыкладанне',

    all: 'Усе',
    favorites: 'Выбранае',
    searchChannels: 'Пошук каналаў…',
    showMore: 'Яшчэ',
    showLess: 'Згарнуць',
    nothingFound: 'Нічога не знойдзена',
    addToFavorites: 'У выбранае',
    removeFromFavorites: 'Выдаліць з выбранага',
    onNow: 'ідзе зараз',

    loadingChannels: 'Загрузка каналаў…',
    channelList: 'Спіс каналаў',
    closeChannelList: 'Закрыць спіс каналаў',
    loadingSchedule: 'Загрузка праграмы…',
    channels: 'Каналы',
    addFavorite: 'Дадаць у выбранае',
    now: 'Зараз',
    next: 'Далей',
    channelSchedule: 'Праграма канала',
    scheduleUnavailable: 'Праграма недаступная',
    fromStart: 'З пачатку',
    general: 'Агульныя',

    today: 'Сёння',
    tomorrow: 'Заўтра',

    enableSound: 'Уключыць гук',
    soundBlockedTv: 'Гук выключаны — націсніце любую кнопку пульта',
    streamUnavailable: 'Паток недаступны',
    streamUnavailableHint: 'Паток не адказвае. Паспрабуйце іншы канал.',
    positionInProgramme: 'Пазіцыя ў перадачы',
    fromProgrammeStart: 'З пачатку перадачы',
    back60: 'Назад на 60 секунд',
    forward60: 'Наперад на 60 секунд',
    live: 'Прамы эфір',
    archive: 'Архів',
    goLive: 'У эфір',
    backToLive: 'Вярнуцца да прамога эфіру',
    pause: 'Пауза',
    play: 'Прайграць',
    sound: 'Гук',
    volume: 'Гучнасць',
    castToTv: 'Трансліраваць на тэлевізар',
    castingToTv: 'Трансляцыя на тэлевізар',
    castingInProgress: 'Ідзе трансляцыя на тэлевізар',
    onTv: 'На ТВ',
    fullscreen: 'Поўны экран',

    tvMode: 'Інтэрфейс для тэлевізара',
    on: 'укл',
    off: 'выкл',
    desktopUi: 'Звычайны інтэрфейс',
    enableTvUi: 'Інтэрфейс пад пульт',
    remoteTest: 'Праверка пульта',
    pairWithHa: 'Спарэнне з HA',
    pairingTitle: 'Спарэнне з Home Assistant',
    pairingCodeLabel: 'Часовы код',
    pairingHint: 'Увядзіце код у дадатку ZALA Control (Home Assistant). Пакуль акно адкрыта, дадатак знойдзе тэлевізар у сетцы і падключыцца.',
    pairingWaiting: 'Чаканне падключэння…',
    pairingConnected: 'Падключана ✓',
    pairingNoNative: 'Спарэнне па кодзе працуе ў Android TV дадатку ZALA TV. У браўзеры выкарыстоўвайце спасылку з токенам.',
    pairingClose: 'OK або «назад» — зачыніць',
    updateMenu: 'Абнаўленне',
    updateTitle: 'Абнаўленне дадатку',
    updateCurrent: 'Усталявана версія',
    updateChecking: 'Правяраю абнаўленні…',
    updateLatest: 'Усталявана апошняя версія',
    updateAvailable: 'Даступна абнаўленне',
    updateDownloading: 'Загрузка абнаўлення…',
    updateInstalling: 'Адкрываю ўсталёўшчык…',
    updatePermission: 'Дазвольце ўсталёўку дадатку для ZALA TV у наладах і націсніце OK яшчэ раз.',
    updateError: 'Не ўдалося праверыць абнаўленні',
    updateNoNative: 'Абнаўленне APK даступна ў Android TV дадатку ZALA TV.',
    updateInstallHint: 'OK — усталяваць',
    exitApp: 'Зачыніць дадатак',
    exitConfirmTitle: 'Зачыніць дадатак?',
    exitConfirmText: 'Трансляцыя спыніцца. Кіраванне з пульта і Home Assistant будзе недаступна да наступнага запуску.',
    exitConfirmCancel: 'Адмена',
    exitConfirmOk: 'Зачыніць',
    backToPlayer: 'Вярнуцца да прагляду',
    controls: 'Панель кіравання',
    menu: 'Меню',
    watch: 'Глядзець',
    mute: 'Выключыць гук',
    yesterday: 'Учора',
    theme: 'Тэма',
    themeDark: 'цёмная',
    themeLight: 'светлая',

    hintVideo: '↑↓ — пераключыць канал · ←→ — перамотка · OK — панэль · «назад» — спіс каналаў',
    hintControls: '←→ — кнопкі · OK — выбраць · ↑↓ — канал · «назад» — схаваць',
    hintChannels: '↑↓ — канал · → — праграма · OK — уключыць · ← — катэгорыі · «назад» — закрыць',
    hintSchedule: '↑↓ — перадача · OK — глядзець · ← або «назад» — да каналаў',
    hintCategories: '↑↓ — катэгорыя · OK — выбраць · → — каналы · «назад» — закрыць',
    hintProgramme: '↑↓ — перадача · ←→ — дзень · OK — глядзець · «назад» — закрыць',
    hintMenu: '↑↓ — пункт · OK — выбраць · «назад» — закрыць',
    hintEpg: '↑↓ — канал · ←→ — час · OK — глядзець · з першага радка ↑ — дні · «назад» — да прагляду',

    probeTitle: 'Праверка пульта і экрана',
    probeKeys: 'Націскайце кнопкі пульта — іх коды з’явяцца тут',
    probeFocus: 'Фокус на старонцы',
    probeExitHint: 'Утрымлівайце «назад» 3 секунды — вярнуцца да прагляду',
  } satisfies typeof ru,
}

export type MsgKey = keyof typeof ru

/** Первый заход — берём язык браузера, если он из наших. */
function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(LS_KEY)
    if (saved === 'ru' || saved === 'en' || saved === 'be') return saved
  } catch { /* приватный режим */ }
  if (typeof navigator === 'undefined') return 'ru'
  const nav = (navigator.language || '').toLowerCase()
  if (nav.startsWith('be')) return 'be'
  if (nav.startsWith('en')) return 'en'
  return 'ru'
}

/** Язык страницы: от него зависят экранные дикторы, проверка орфографии, шрифты. */
function applyHtmlLang(lang: Lang): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}

interface LangState {
  lang: Lang
  setLang(lang: Lang): void
}

export const useLang = create<LangState>((set) => ({
  lang: detectLang(),
  setLang: (lang) => {
    try { localStorage.setItem(LS_KEY, lang) } catch { /* приватный режим */ }
    applyHtmlLang(lang)
    set({ lang })
  },
}))

applyHtmlLang(useLang.getState().lang)

/** Перевод по ключу на текущем языке (без подписки на изменения). */
export function t(key: MsgKey, lang: Lang = useLang.getState().lang): string {
  return messages[lang][key]
}

/** Перевод с перерисовкой при смене языка. */
export function useT() {
  const lang = useLang((s) => s.lang)
  return useCallback((key: MsgKey) => t(key, lang), [lang])
}

/** Время «ЧЧ:ММ»: в телепрограмме на всех трёх языках приняты 24 часа. */
export function fmtTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** День для переключателя дней: «сб, 19 дек.», «Sat, Dec 19». */
export function fmtDay(ts: number, lang: Lang = useLang.getState().lang): string {
  const d = new Date(ts)
  const weekday = WEEKDAYS[lang][d.getDay()]
  const month = MONTHS[lang][d.getMonth()]
  // в английском месяц идёт перед числом
  return lang === 'en' ? `${weekday}, ${month} ${d.getDate()}` : `${weekday}, ${d.getDate()} ${month}`
}

/** Текущий язык как параметр lang= для OTT API. */
export function apiLang(): string {
  return API_LANG[useLang.getState().lang]
}
