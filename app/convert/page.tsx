import { ConvertPage } from '@/components/convert/convert-page'

export const metadata = {
  title: 'Convert — HTML Docs',
  description:
    'Drop a Word doc, Excel sheet, or PowerPoint — or paste plaintext, HTML, markdown — and convert it into a polished HTML doc, Google Doc, or downloadable file.',
}

export default function ConvertRoute() {
  return <ConvertPage />
}
