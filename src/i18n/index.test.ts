import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const LANG_KEY = 'zala-web.lang'

/** Каждый тест начинает с чистого хранилища и русского браузера. */
beforeEach(() => {
  localStorage.clear()
  setNavigatorLanguage('ru-RU')
})

/** Язык, который «сообщает» браузер при первом заходе. */
function setNavigatorLanguage(language: string | undefined): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: language === undefined ? undefined : { language },
    configurable: true,
    writable: true,
  })
}

/** Модуль пересоздаётся: язык определяется заново при каждом импорте. */
async function loadI18n() {
  vi.resetModules()
  return import('./index')
}

describe('i18n — словари', () => {
  it('английский и белорусский переводят те же ключи, что и русский', async () => {
    const { messages } = await loadI18n()
    const keys = Object.keys(messages.ru)

    expect(keys.length).toBeGreaterThan(30)
    expect(Object.keys(messages.en)).toEqual(keys)
    expect(Object.keys(messages.be)).toEqual(keys)
    for (const lang of ['en', 'be'] as const) {
      for (const key of keys) expect(messages[lang][key as keyof typeof messages.ru].trim()).not.toBe('')
    }
  })

  it('t() отдаёт перевод на выбранном языке', async () => {
    const { t, useLang } = await loadI18n()

    expect(t('all')).toBe('Все')
    useLang.getState().setLang('en')
    expect(t('all')).toBe('All')
    expect(t('schedule')).toBe('Guide')
    useLang.getState().setLang('be')
    expect(t('all')).toBe('Усе')
    expect(t('schedule')).toBe('Праграма')
  })
})

describe('i18n — выбор языка', () => {
  afterEach(() => {
    setNavigatorLanguage('ru-RU')
  })

  it('первый заход берёт язык браузера, если он наш; иначе — русский', async () => {
    setNavigatorLanguage('be-BY')
    expect((await loadI18n()).useLang.getState().lang).toBe('be')
    setNavigatorLanguage('en-US')
    expect((await loadI18n()).useLang.getState().lang).toBe('en')
    setNavigatorLanguage('pl-PL')
    expect((await loadI18n()).useLang.getState().lang).toBe('ru')
  })

  it('выбранный язык запоминается и побеждает язык браузера', async () => {
    const first = await loadI18n()
    first.useLang.getState().setLang('en')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')

    setNavigatorLanguage('be-BY')
    const second = await loadI18n()
    expect(second.useLang.getState().lang).toBe('en')
    expect(second.apiLang()).toBe('ENG')
  })

  it('неверная запись в хранилище не ломает определение языка', async () => {
    localStorage.setItem(LANG_KEY, 'klingon')
    setNavigatorLanguage('en-US')

    expect((await loadI18n()).useLang.getState().lang).toBe('en')
  })
})

describe('i18n — форматирование', () => {
  it('время всегда 24-часовое', async () => {
    const { fmtTime } = await loadI18n()

    expect(fmtTime(new Date(2026, 11, 19, 9, 5).getTime())).toBe('09:05')
    expect(fmtTime(new Date(2026, 11, 19, 23, 45).getTime())).toBe('23:45')
  })

  it('день форматируется на языке интерфейса', async () => {
    const { fmtDay } = await loadI18n()
    // 19 декабря 2026 — суббота
    const ts = new Date(2026, 11, 19).getTime()

    expect(fmtDay(ts, 'ru')).toBe('сб, 19 дек.')
    expect(fmtDay(ts, 'en')).toBe('Sat, Dec 19')
    expect(fmtDay(ts, 'be')).toBe('сб, 19 снеж.')
    // по умолчанию — текущий язык
    expect(fmtDay(ts)).toBe('сб, 19 дек.')
  })

  it('на любую дату года находится день недели и месяц', async () => {
    const { fmtDay } = await loadI18n()

    // полный год, начиная с середины месяца: 366 дат покрывают все дни недели и месяцы
    for (let i = 0; i < 366; i++) {
      const d = new Date(2026, 5, 15 + i)
      for (const lang of ['ru', 'en', 'be'] as const) {
        const text = fmtDay(d.getTime(), lang)
        expect(text, `${lang}: ${d}`).not.toMatch(/undefined/)
        expect(text.split(/[ ,]+/).filter(Boolean), `${lang}: ${d}`).toHaveLength(3)
      }
    }
  })
})
