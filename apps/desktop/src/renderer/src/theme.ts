import { useCallback, useEffect, useState } from 'react'

/**
 * Light/dark theme controller for the desktop app. The palette itself lives in
 * styles.css as CSS variables that flip under `.dark` — this module only owns
 * *which* mode is active: it toggles the `.dark` class on <html>, persists the
 * choice, and defaults to the OS `prefers-color-scheme` on first launch.
 */

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'hd-theme'

function systemTheme(): Theme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** The theme to boot with: an explicit saved choice, else the OS preference. */
export function getInitialTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'light' || saved === 'dark' ? saved : systemTheme()
}

/** Reflect a theme onto <html> (toggles `.dark`). Does not persist. */
export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

/**
 * Apply the boot theme before React renders so there's no light-mode flash on
 * a dark launch. Call once from the renderer entrypoint.
 */
export function initTheme(): void {
  applyTheme(getInitialTheme())
}

/** React binding: `[theme, toggle, setTheme]`, kept in sync with <html>. */
export function useTheme(): [Theme, () => void, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme)

  // Keep <html> and localStorage in step with state.
  useEffect(() => {
    applyTheme(theme)
    localStorage.setItem(STORAGE_KEY, theme)
  }, [theme])

  // Follow the OS only while the user hasn't made an explicit choice.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem(STORAGE_KEY)) setThemeState(e.matches ? 'dark' : 'light')
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const setTheme = useCallback((t: Theme) => setThemeState(t), [])
  const toggle = useCallback(() => setThemeState((t) => (t === 'dark' ? 'light' : 'dark')), [])
  return [theme, toggle, setTheme]
}

/**
 * True while the app renders dark. Unlike useTheme (whose state is per-hook
 * instance), this observes the `.dark` class on <html> itself, so any
 * component stays in sync no matter where the toggle lives. Use for content
 * that must match the app theme (e.g. synthesized Status docs).
 */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const obs = new MutationObserver(() =>
      setDark(document.documentElement.classList.contains('dark')),
    )
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}
