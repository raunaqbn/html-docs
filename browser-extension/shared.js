/**
 * Shared logic used by both the popup and the background service worker:
 * read settings, capture the active tab's content, and create a doc via the
 * HTML-Docs `POST /api/v1/docs` endpoint.
 */
import { extractMainContent } from './extractor.js'

const DEFAULTS = { baseUrl: 'http://localhost:3000', apiKey: '' }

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

/** POST captured HTML to the app, returning the response plus an editorUrl. */
export async function createDoc(captured, overrideTitle) {
  const { baseUrl, apiKey } = await getSettings()
  if (!baseUrl) {
    throw new Error('Set your HTML-Docs URL in the extension options first.')
  }

  const title = (overrideTitle || captured.title || 'Untitled Document').trim()
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  let resp
  try {
    resp = await fetch(`${baseUrl}/api/v1/docs`, {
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
