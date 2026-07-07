import { app, BrowserWindow, shell, protocol, net } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { registerIpcHandlers, vault, agents } from './ipc'

// vault://doc/<relpath> serves files from the open vault — lets the
// renderer load doc-relative images regardless of its own origin
// (localhost in dev, app bundle in prod) while saved files keep portable
// relative paths.
protocol.registerSchemesAsPrivileged([
  { scheme: 'vault', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 800,
    minHeight: 560,
    title: 'HTML Docs',
    // macOS: hide the OS title bar but keep the traffic lights, pinned so the
    // whole group (3×12px buttons + 2×8px gaps ≈ 52px) sits INSIDE the 64px
    // icon rail — above its icons, never straddling the rail border or any
    // content. 'hidden' — not 'hiddenInset' — honours trafficLightPosition.
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
    trafficLightPosition:
      process.platform === 'darwin' ? { x: 7, y: 13 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload uses contextBridge only; no remote content is loaded
    },
  })

  // External links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(() => {
  protocol.handle('vault', (request) => {
    const root = vault.rootPath
    if (!root) return new Response('No vault open', { status: 404 })
    const url = new URL(request.url)
    // vault://doc/<relpath> — host is 'doc', pathname carries the file.
    const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
    const abs = path.normalize(path.join(root, relPath))
    if (!abs.startsWith(path.normalize(root + path.sep))) {
      return new Response('Forbidden', { status: 403 })
    }
    return net.fetch(pathToFileURL(abs).toString())
  })

  registerIpcHandlers()
  const win = createWindow()

  // Headless verification hook: HTMLDOCS_SCREENSHOT=/path.png captures the
  // window after load and exits. Used by agent/CI smoke tests; inert in
  // normal runs.
  const screenshotPath = process.env.HTMLDOCS_SCREENSHOT
  if (screenshotPath) {
    const delayMs = Number(process.env.HTMLDOCS_SCREENSHOT_DELAY_MS) || 4000
    // Keep the window unoccluded: a covered window (macOS) stops compositing
    // its out-of-process iframes (the sandboxed srcdoc stage), which then
    // captures as a black pane. Screenshot runs float above everything.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          win.show()
          win.focus()
          const image = await win.webContents.capturePage()
          const { promises: fs } = await import('node:fs')
          await fs.writeFile(screenshotPath, image.toPNG())
        } finally {
          app.quit()
        }
      }, delayMs)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void agents.stopAll()
})
