/**
 * Shared logic used by both the popup and the background service worker:
 * read settings, capture the active tab's content, and create a doc via the
 * HTML-Docs `POST /api/v1/docs` endpoint.
 */
import { extractMainContent } from './extractor.js'

const DEFAULTS = { baseUrl: 'http://localhost:3000', apiKey: '', beautify: true }

export async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULTS)
  s.baseUrl = (s.baseUrl || '').trim().replace(/\/+$/, '')
  s.apiKey = (s.apiKey || '').trim()
  return s
}

/** Inject the extractor into the tab and return { html, title, url }. */
export async function captureTab(tabId) {
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    func: extractMainContent,
  })
  const result = injection?.result
  if (!result || !result.html) {
    throw new Error('Could not extract readable content from this page.')
  }
  return result
}

/**
 * POST captured HTML to the app, returning the response plus an editorUrl.
 *
 * When `beautify` is enabled (the default), the content is sent to the
 * design-system beautifier endpoint, which redesigns it into a polished
 * document with explanatory diagrams before persisting. Otherwise the raw
 * cleaned HTML is stored as-is.
 */
export async function createDoc(captured, overrideTitle, opts = {}) {
  const settings = await getSettings()
  const { baseUrl, apiKey } = settings
  if (!baseUrl) {
    throw new Error('Set your HTML-Docs URL in the extension options first.')
  }
  const beautify = opts.beautify ?? settings.beautify

  const title = (overrideTitle || captured.title || 'Untitled Document').trim()
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const endpoint = beautify ? '/api/v1/docs/beautify' : '/api/v1/docs'

  let resp
  try {
    resp = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ html: captured.html, title }),
    })
  } catch {
    throw new Error(`Could not reach ${baseUrl}. Is the app running?`)
  }

  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (HTTP ${resp.status}).`)
  }

  // Owned docs (API key present) open in the full editor; anonymous docs use
  // the share/edit URL returned by the API.
  const editorUrl = data.owned
    ? `${baseUrl}/documents/${data.id}`
    : data.editUrl || data.url
  return { ...data, editorUrl }
}

/** End-to-end: capture a tab and create a doc from it. */
export async function captureAndSend(tabId, overrideTitle) {
  const captured = await captureTab(tabId)
  return createDoc(captured, overrideTitle)
}
