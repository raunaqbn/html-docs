import type { Metadata } from 'next'
import { AppNav } from '@/components/app-nav'
import { SettingsNavigation } from '@/components/settings/settings-navigation'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppNav workspace />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <SettingsNavigation />
        <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}
