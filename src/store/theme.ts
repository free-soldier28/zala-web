import { create } from 'zustand'

const LS_KEY = 'zala-web.theme'

function loadDark(): boolean {
  try {
    return localStorage.getItem(LS_KEY) !== 'light'
  } catch {
    return true // приватный режим — остаёмся на тёмной теме по умолчанию
  }
}

interface ThemeState {
  dark: boolean
  setDark(dark: boolean): void
  toggle(): void
}

function apply(dark: boolean): void {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('dark', dark)
}

/** Тёмная тема по умолчанию. Выбор хранится в localStorage и сразу применяется к <html>. */
export const useTheme = create<ThemeState>((set, get) => ({
  dark: loadDark(),
  setDark: (dark) => {
    try { localStorage.setItem(LS_KEY, dark ? 'dark' : 'light') } catch { /* приватный режим */ }
    apply(dark)
    set({ dark })
  },
  toggle: () => get().setDark(!get().dark),
}))

// при старте приводим <html> в соответствие с сохранённой темой
apply(useTheme.getState().dark)
