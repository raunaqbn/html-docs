import type { Metadata } from 'next'
import { Inter, Source_Serif_4, JetBrains_Mono, Work_Sans } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { LazyAuthProvider } from '@/lib/lazy-auth-provider'
import { Toaster } from '@/components/ui/sonner'
import { PageViewTracker } from '@/components/page-view-tracker'
import { WebMcpPublisher } from '@/components/webmcp-publisher'
import { getShareBaseUrl } from '@/lib/share-url'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  variable: '--font-source-serif',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains',
  display: 'swap',
})

// Work Sans — added to the toolbar font picker. next/font self-hosts
// the file so we don't need a Google Fonts <link> tag.
const workSans = Work_Sans({
  subsets: ['latin'],
  variable: '--font-work-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  // Resolves relative OpenGraph / Twitter image URLs (e.g. `/api/og/<id>`)
  // to absolute URLs that link unfurlers can fetch.
  metadataBase: new URL(getShareBaseUrl() || 'https://www.html-docs.com'),
  title: 'HTML Docs - Edit AI-Generated HTML Like Google Docs',
  description: 'Turn AI artifacts — HTML, documents, decks, web pages — into live, editable pages. Publish from the terminal, edit collaboratively in the browser, update over the API.',
  generator: 'v0.app',
  icons: {
    // SVG only — drops the legacy v0-branded PNG variants. The SVG renders
    // crisp at every size and matches the in-app document mark (ink + citron).
    icon: [
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/icon.svg',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} ${jetbrainsMono.variable} ${workSans.variable} bg-background`}
    >
      <body className="font-sans antialiased">
        <LazyAuthProvider>
          {children}
          <Toaster />
          <PageViewTracker />
          <WebMcpPublisher />
        </LazyAuthProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
