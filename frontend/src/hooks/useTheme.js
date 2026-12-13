import { createContext, createElement, useContext, useLayoutEffect, useMemo, useState } from 'react'

const THEME_KEY = 'asklytics-theme'
const ThemeContext = createContext(null)

function readPreference(key, allowed, fallback) {
  try {
    const value = window.localStorage.getItem(key)
    return allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}

function resolveTheme(theme) {
  return theme === 'dark' || (theme === 'system' && (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false))
    ? 'dark'
    : 'light'
}

function applyAppearance(theme) {
  const dark = resolveTheme(theme) === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => readPreference(THEME_KEY, ['light', 'dark', 'system'], 'system'))
  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(theme))

  useLayoutEffect(() => {
    applyAppearance(theme)
    setResolvedTheme(resolveTheme(theme))
    try {
      window.localStorage.setItem(THEME_KEY, theme)
    } catch {
      // The current session still uses the selected appearance if storage is unavailable.
    }
    if (theme !== 'system') return undefined
    const preference = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!preference) return undefined
    const update = () => {
      applyAppearance('system')
      setResolvedTheme(resolveTheme('system'))
    }
    preference.addEventListener?.('change', update)
    return () => preference.removeEventListener?.('change', update)
  }, [theme])

  const value = useMemo(() => ({ theme, setTheme, resolvedTheme }), [theme, resolvedTheme])
  return createElement(ThemeContext.Provider, { value }, children)
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
