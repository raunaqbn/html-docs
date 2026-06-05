import { ConvertPage } from '@/components/convert/convert-page'

export const metadata = {
  title: 'Convert — HTML Docs',
  description:
    'Paste anything — plaintext, HTML, markdown — and convert it into a polished HTML doc, Google Doc, or downloadable HTML file.',
}

export default function ConvertRoute() {
  return <ConvertPage />
}
