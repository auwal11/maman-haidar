import { useEffect, useState } from 'react'
import { AdminExperience } from './components/AdminExperience'
import { CustomerExperience } from './components/CustomerExperience'
import type { Locale } from './lib/copy'

export default function App() {
  const [locale, setLocale] = useState<Locale>('en')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = locale === 'ha' ? 'ha' : 'en'
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      const active = meta.dataset.themeColor === theme
      meta.media = active ? 'all' : 'not all'
    })
    document.title = 'MAMAN HAIDAR — Digital Asset OTC'
  }, [locale, theme])

  const shared = { locale, setLocale, theme, toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light') }
  return isAdmin ? <AdminExperience {...shared} /> : <CustomerExperience {...shared} />
}
