import { useEffect, useState } from 'react'
import { AdminExperience } from './components/AdminExperience'
import { CustomerExperience } from './components/CustomerExperience'
import type { Locale } from './lib/copy'

type ThemeMode = 'auto' | 'light' | 'dark'
type Theme = Exclude<ThemeMode, 'auto'>

const THEME_MODE_KEY = 'maman-haidar:theme-mode'

function readThemeMode(): ThemeMode {
  const saved = window.localStorage.getItem(THEME_MODE_KEY)
  return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto'
}

function getScheduledTheme(): Theme {
  const hour = new Date().getHours()
  return hour >= 19 || hour < 6 ? 'dark' : 'light'
}

export default function App() {
  const [locale, setLocale] = useState<Locale>('en')
  const [themeMode, setThemeMode] = useState<ThemeMode>(readThemeMode)
  const [theme, setTheme] = useState<Theme>(() => {
    const savedMode = readThemeMode()
    return savedMode === 'auto' ? getScheduledTheme() : savedMode
  })
  const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = locale === 'ha' ? 'ha' : 'en'
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      const active = meta.dataset.themeColor === theme
      meta.media = active ? 'all' : 'not all'
    })
    document.title = 'MAMAN HAIDAR — CRYPTO EXCHANGE'
  }, [locale, theme])

  useEffect(() => {
    window.localStorage.setItem(THEME_MODE_KEY, themeMode)
    if (themeMode !== 'auto') {
      setTheme(themeMode)
      return
    }

    const updateScheduledTheme = () => setTheme(getScheduledTheme())
    updateScheduledTheme()
    document.addEventListener('visibilitychange', updateScheduledTheme)
    return () => document.removeEventListener('visibilitychange', updateScheduledTheme)
  }, [themeMode])

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    window.localStorage.setItem(THEME_MODE_KEY, nextTheme)
    setThemeMode(nextTheme)
    setTheme(nextTheme)
  }
  const resetThemeToAuto = () => {
    window.localStorage.setItem(THEME_MODE_KEY, 'auto')
    setThemeMode('auto')
    setTheme(getScheduledTheme())
  }

  const shared = { locale, setLocale, theme, themeMode, toggleTheme, resetThemeToAuto }
  return isAdmin ? <AdminExperience {...shared} /> : <CustomerExperience {...shared} />
}
