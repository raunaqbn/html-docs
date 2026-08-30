import type { Metadata } from 'next'
import { DocumentsLibraryProvider } from '@/components/dashboard/documents-library-context'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default function WorkspacesLayout({ children }: { children: React.ReactNode }) {
  return <DocumentsLibraryProvider>{children}</DocumentsLibraryProvider>
}
