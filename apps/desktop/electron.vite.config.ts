import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    // Bundle the workspace editor package (shipped as TS source) into the
    // main build; externalize real node deps (cheerio, chokidar).
    plugins: [externalizeDepsPlugin({ exclude: ['@html-docs/editor'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react(), tailwindcss()],
  },
})
