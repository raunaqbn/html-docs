import { ConvertPage } from '@/components/convert/convert-page'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Convert — HTML Docs',
  description:
    'Drop a Word doc, Excel sheet, or PowerPoint — or paste plaintext, HTML, markdown — and convert it into a polished HTML doc, Google Doc, or downloadable file.',
  path: '/convert',
  keywords: ['convert document to HTML', 'Word to HTML', 'Markdown to HTML'],
})

export default function ConvertRoute() {
  return <ConvertPage />
}
