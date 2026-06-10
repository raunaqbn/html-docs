import type { HtmlDocsApi } from '../../shared/ipc-contract'

declare global {
  interface Window {
    htmldocs: HtmlDocsApi
  }
}

export {}
