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
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#091310' : '#F7F6F2')
    document.title = 'MAMAN HAIDAR — Digital Asset OTC'
  }, [locale, theme])

  const shared = { locale, setLocale, theme, toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light') }
  return isAdmin ? <AdminExperience {...shared} /> : <CustomerExperience {...shared} />
}
