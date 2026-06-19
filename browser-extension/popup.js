import { captureTab, createDoc, getSettings } from './shared.js'

const $title = document.getElementById('title')
const $beautify = document.getElementById('beautify')
const $send = document.getElementById('send')
const $status = document.getElementById('status')
const $source = document.getElementById('source')
const $target = document.getElementById('target')

let activeTab = null

function setStatus(message, kind) {
  $status.textContent = message
  $status.className = `status ${kind}`
  $status.hidden = !message
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  activeTab = tab
  if (tab) {
    $title.value = tab.title || ''
    $source.textContent = tab.url || ''
  }

  const { baseUrl, apiKey, beautify } = await getSettings()
  $beautify.checked = beautify
  $target.textContent = baseUrl
    ? `→ ${baseUrl.replace(/^https?:\/\//, '')}${apiKey ? ' (signed in)' : ''}`
    : 'No URL configured'

  const scriptable = tab?.url && /^https?:|^file:/.test(tab.url)
  if (!scriptable) {
    setStatus('This page type cannot be captured.', 'error')
    $send.disabled = true
  }
}

// Remember the toggle so the right-click menu uses the same preference.
$beautify.addEventListener('change', () => {
  chrome.storage.sync.set({ beautify: $beautify.checked })
})

$send.addEventListener('click', async () => {
  if (!activeTab?.id) return
  const beautify = $beautify.checked
  $send.disabled = true
  setStatus('Capturing page…', 'info')
  try {
    const captured = await captureTab(activeTab.id)
    setStatus(
      beautify
        ? 'Designing your document… this can take up to a minute.'
        : 'Creating document…',
      'info',
    )
    const doc = await createDoc(captured, $title.value, { beautify })
    setStatus('Opening editor…', 'ok')
    await chrome.tabs.create({ url: doc.editorUrl })
    window.close()
  } catch (err) {
    setStatus(err.message || 'Something went wrong.', 'error')
    $send.disabled = false
  }
})

document.getElementById('options').addEventListener('click', (e) => {
  e.preventDefault()
  chrome.runtime.openOptionsPage()
})

init()
