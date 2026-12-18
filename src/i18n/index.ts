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
