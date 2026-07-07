import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { initTheme } from './theme'
import './styles.css'

// Set the light/dark class before first paint so a dark launch doesn't flash.
initTheme()

// Flag macOS so panes can reserve the traffic-light safe zone (see --tl-safe-*
// and .pl-tl in styles.css). Only macOS overlays the window buttons on content.
document.documentElement.classList.toggle(
  'is-mac',
  navigator.platform.toUpperCase().includes('MAC'),
)

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
