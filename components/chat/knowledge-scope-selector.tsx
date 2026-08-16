'use client'

import { Database } from 'lucide-react'
import type { DocsmithKnowledgeScope } from '@/lib/search/knowledge-scope'

const SCOPE_DESCRIPTIONS: Record<DocsmithKnowledgeScope, string> = {
  document: 'Use only the open document',
  library: 'Search every document you own',
  workspace: 'Search documents in this team workspace',
  internet: 'Search the live web and use the open document',
}

export function KnowledgeScopeSelector({
  value,
  hasWorkspace,
  onChange,
}: {
  value: DocsmithKnowledgeScope
  hasWorkspace: boolean
  onChange: (scope: DocsmithKnowledgeScope) => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-3 py-2.5">
      <div className="min-w-0">
        <label
          htmlFor="docsmith-knowledge-scope"
          className="flex items-center gap-1.5 text-xs font-medium text-foreground"
        >
          <Database className="size-3 text-muted-foreground" /> Knowledge scope
        </label>
        <p
          id="docsmith-knowledge-scope-description"
          className="mt-0.5 text-xs leading-4 text-muted-foreground"
        >
          {SCOPE_DESCRIPTIONS[value]}
        </p>
      </div>
      <select
        id="docsmith-knowledge-scope"
        value={value}
        aria-describedby="docsmith-knowledge-scope-description"
        onChange={(event) =>
          onChange(event.target.value as DocsmithKnowledgeScope)
        }
        className="h-8 max-w-[11rem] shrink-0 rounded-md border border-border bg-background px-2 text-xs font-semibold outline-none focus:border-citron-signal focus:ring-2 focus:ring-citron-signal/20"
      >
        <option value="document">This document</option>
        <option value="library">All my documents</option>
        {hasWorkspace && <option value="workspace">Team workspace</option>}
        <option value="internet">Internet + this doc</option>
      </select>
    </div>
  )
}
