'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { Search, X } from 'lucide-react'

interface DocumentsLibraryContextValue {
  searchQuery: string
  setSearchQuery: (query: string) => void
}

const DocumentsLibraryContext = createContext<DocumentsLibraryContextValue | null>(null)

export function DocumentsLibraryProvider({ children }: { children: ReactNode }) {
  const [searchQuery, setSearchQuery] = useState('')

  return (
    <DocumentsLibraryContext.Provider value={{ searchQuery, setSearchQuery }}>
      {children}
    </DocumentsLibraryContext.Provider>
  )
}

export function useDocumentsLibrary() {
  return useContext(DocumentsLibraryContext)
}

/** Drive-style location search shared by the folder and document sections. */
export function DocumentsLibrarySearch({ mobile = false }: { mobile?: boolean }) {
  const library = useDocumentsLibrary()
  const searchParams = useSearchParams()
  const inputRef = useRef<HTMLInputElement>(null)
  const activeTab = searchParams.get('tab')
  const isLibraryView = !activeTab || activeTab === 'all' || activeTab === 'shared'

  useEffect(() => {
    if (!isLibraryView) return

    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isTyping = target?.matches('input, textarea, [contenteditable="true"]')
      const matchesViewport = window.matchMedia(
        mobile ? '(max-width: 1023px)' : '(min-width: 1024px)',
      ).matches
      if (event.key === '/' && !isTyping && matchesViewport) {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [isLibraryView, mobile])

  if (!library || !isLibraryView) return null

  return (
    <div
      className={
        mobile
          ? 'border-b border-border bg-background px-4 py-3 lg:hidden'
          : 'hidden w-full min-w-0 lg:block'
      }
    >
      <div className="relative min-w-0 flex-1">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={inputRef}
          type="search"
          value={library.searchQuery}
          onChange={(event) => library.setSearchQuery(event.target.value)}
          placeholder="Search this location"
          aria-label="Search folders and documents in this location"
          aria-keyshortcuts="/"
          className="h-10 w-full rounded-xl border border-transparent bg-muted/70 pl-10 pr-20 text-sm text-foreground outline-none transition-[background-color,border-color,box-shadow] placeholder:text-muted-foreground hover:bg-muted focus:border-citron-mark focus:bg-background focus:ring-[3px] focus:ring-citron-signal/25"
        />
        {library.searchQuery ? (
          <button
            type="button"
            onClick={() => {
              library.setSearchQuery('')
              inputRef.current?.focus()
            }}
            className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            aria-label="Clear search"
          >
            <X className="size-4" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-muted-foreground md:block">
            /
          </kbd>
        )}
      </div>
    </div>
  )
}
