'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { BookOpen, FileText, Film, Globe, MessageSquareText, Sparkles, Users } from 'lucide-react'

interface SidebarProps {
  counts: {
    all: number
    shared: number
    published: number
    courses: number
    videos: number
  }
}

interface NavItem {
  label: string
  icon: React.ReactNode
  tab: string
  count: number
}

/**
 * Left sidebar for the /documents dashboard. Drives tab navigation via
 * ?tab= search params so the server component can decide which view to
 * render. Includes a link to the Docsmith chat creation page.
 */
export function DashboardSidebar({ counts }: SidebarProps) {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const activeTab = searchParams.get('tab') || 'all'

  const libraryItems: NavItem[] = [
    {
      label: 'All Pages',
      icon: <FileText className="size-[18px]" />,
      tab: 'all',
      count: counts.all,
    },
    {
      label: 'Shared with me',
      icon: <Users className="size-[18px]" />,
      tab: 'shared',
      count: counts.shared,
    },
  ]
  const creationItems: NavItem[] = [
    {
      label: 'Published Sites',
      icon: <Globe className="size-[18px]" />,
      tab: 'published',
      count: counts.published,
    },
    {
      label: 'Courses',
      icon: <BookOpen className="size-[18px]" />,
      tab: 'courses',
      count: counts.courses,
    },
    {
      label: 'Videos',
      icon: <Film className="size-[18px]" />,
      tab: 'videos',
      count: counts.videos,
    },
  ]

  const renderItems = (items: NavItem[]) => items.map((item) => {
    const isActive = pathname === '/documents' && activeTab === item.tab
    return (
      <Link
        key={item.tab}
        href={item.tab === 'all' ? '/documents' : `/documents?tab=${item.tab}`}
        className={`
          flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors
          ${isActive
            ? 'bg-accent-soft text-foreground font-semibold'
            : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          }
        `}
      >
        <span className="shrink-0">{item.icon}</span>
        <span className="flex-1 truncate">{item.label}</span>
        <span
          className={`
            min-w-[22px] text-center rounded-full px-1.5 py-[1px] text-[10px] font-semibold
            ${isActive
              ? 'bg-background/80 text-foreground'
              : 'bg-muted text-muted-foreground'
            }
          `}
        >
          {item.count}
        </span>
      </Link>
    )
  })

  return (
    <aside className="hidden md:flex w-[220px] shrink-0 flex-col border-r bg-card" style={{ borderColor: 'var(--border)' }}>
      <nav className="flex-1 px-3 py-5">
        <p className="eyebrow mb-3 px-2.5 text-[10px]">Library</p>

        <div className="space-y-0.5">
          {renderItems(libraryItems)}
        </div>

        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Creations</p>
          <div className="space-y-0.5">
            {renderItems(creationItems)}
          </div>
        </div>

        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Ask</p>
          <Link
            href="/ask"
            aria-current={pathname === '/ask' ? 'page' : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
              pathname === '/ask'
                ? 'bg-accent-soft font-semibold text-foreground'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            }`}
          >
            <MessageSquareText className="size-[18px]" />
            <span className="flex-1 truncate">Ask HTML Docs</span>
          </Link>
        </div>

        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Create</p>
          <Link
            href="/chat"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            <Sparkles className="size-[18px]" />
            <span className="flex-1 truncate">Chat with Docsmith</span>
          </Link>
        </div>
      </nav>
    </aside>
  )
}
