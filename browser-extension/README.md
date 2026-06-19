# Send to HTML-Docs — Chrome extension

Capture the main readable content of any web page and turn it into an editable
[HTML-Docs](../) document with one click. The extension extracts the page's
article/main content (reader-mode style), strips nav/ads/sidebars, and POSTs it
to the app's `POST /api/v1/docs` endpoint, then opens the new document in the
editor.

## Install (unpacked)

1. Open `chrome://extensions` in Chrome (or any Chromium browser).
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this `browser-extension/` folder.
4. Pin the extension if you like, then open its **Settings** (right-click the
   icon → Options, or the "Settings" link in the popup).

## Configure

- **HTML-Docs URL** — base URL of your app. Defaults to `http://localhost:3000`.
  Set it to your deployed domain (e.g. `https://your-app.vercel.app`) to send
  pages there.
- **Agent API key** (optional) — paste an `hdk_…` key from the app's
  **Settings → API keys** page. With a key, captured pages become **private
  documents you own** and open in the full `/documents/<id>` editor. Without a
  key, they become anonymous **unlisted** docs opened via their share link.

## Use

- **Popup:** click the toolbar icon → edit the title if you want →
  **Capture & open in editor**.
- **Right-click menu:** right-click any page → **Send page to HTML-Docs**. A
  green ✓ badge means success; a red ! badge means it failed (check the popup
  or the service-worker console for the error).

## How it works

| File | Role |
| --- | --- |
| `manifest.json` | MV3 manifest (popup, options, background, context menu). |
| `extractor.js` | Reader-mode extractor injected into the page via `chrome.scripting`. Scores text-dense blocks, strips junk, absolutizes image/link URLs, and returns a self-contained HTML document. |
| `shared.js` | Reads settings, captures the tab, and POSTs to `/api/v1/docs`. |
| `popup.{html,css,js}` | One-click capture UI with an editable title. |
| `options.{html,js}` | URL + API-key settings (stored in `chrome.storage.sync`). |
| `background.js` | Context-menu entry point. |

Requests are sent from the extension's own context (popup / service worker), so
they bypass page CORS — no CORS changes to the app are needed. The endpoint
caps bodies at **2 MB**; very large pages may be rejected (HTTP 413), in which
case the popup shows the error.

## Notes

- Chrome internal pages (`chrome://`, the Web Store) can't be scripted; the
  popup disables capture on those.
- The extractor keeps images by `src` (and common lazy-load attributes) and
  drops `srcset`/`sizes` to keep the payload small and predictable.
