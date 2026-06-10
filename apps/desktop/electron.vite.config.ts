import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // No externalizeDepsPlugin: every dependency (cheerio, chokidar, the
  // workspace editor package) is pure JS and gets bundled into out/, so
  // the packaged app ships no node_modules and electron-builder never has
  // to traverse pnpm's workspace symlinks. electron + node builtins stay
  // external automatically.
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), tailwindcss()],
  },
})
