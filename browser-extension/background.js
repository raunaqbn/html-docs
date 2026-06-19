/**
 * Background service worker: registers a right-click context menu that sends
 * the current page to HTML-Docs and opens the resulting editor in a new tab.
 */
import { captureAndSend } from './shared.js'

const MENU_ID = 'send-to-html-docs'

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Send page to HTML-Docs',
    contexts: ['page', 'selection', 'action'],
  })
})

function flashBadge(text, color) {
  chrome.action.setBadgeText({ text })
  chrome.action.setBadgeBackgroundColor({ color })
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000)
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return
  try {
    const doc = await captureAndSend(tab.id)
    await chrome.tabs.create({ url: doc.editorUrl })
    flashBadge('✓', '#16a34a')
  } catch (err) {
    console.error('[Send to HTML-Docs]', err)
    flashBadge('!', '#dc2626')
  }
})
