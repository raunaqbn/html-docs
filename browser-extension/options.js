import { getSettings } from './shared.js'

const $baseUrl = document.getElementById('baseUrl')
const $apiKey = document.getElementById('apiKey')
const $save = document.getElementById('save')
const $saved = document.getElementById('saved')

async function load() {
  const { baseUrl, apiKey } = await getSettings()
  $baseUrl.value = baseUrl
  $apiKey.value = apiKey
}

$save.addEventListener('click', async () => {
  const baseUrl = $baseUrl.value.trim().replace(/\/+$/, '')
  const apiKey = $apiKey.value.trim()
  await chrome.storage.sync.set({ baseUrl, apiKey })
  $saved.hidden = false
  setTimeout(() => {
    $saved.hidden = true
  }, 2000)
})

load()
