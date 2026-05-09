'use client'

import { formatDistanceToNow } from 'date-fns'
import { FileText, MoreHorizontal, Trash2, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { deleteDocument } from '@/lib/actions/documents'
import type { Document } from '@/lib/types'

interface DocumentCardProps {
  document: Document
  onDelete: () => void
}

export function DocumentCard({ document, onDelete }: DocumentCardProps) {
  const handleDelete = async () => {
    if (confirm('Are you sure you want to delete this document?')) {
      await deleteDocument(document.id)
      onDelete()
    }
  }

  return (
    <Link 
      href={`/documents/${document.id}`}
      className="group block card-editorial transition-all hover:shadow-lg hover:border-accent/20"
    >
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-lg bg-accent/10 flex items-center justify-center">
            <FileText className="size-5 text-accent" />
          </div>
          <div>
            <h3 className="font-serif text-lg font-semibold group-hover:text-accent transition-colors">
              {document.title}
            </h3>
            <p className="text-xs text-muted-foreground">
              Updated {formatDistanceToNow(new Date(document.updated_at), { addSuffix: true })}
            </p>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button 
              onClick={(e) => e.preventDefault()}
              className="size-8 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-muted transition-all"
            >
              <MoreHorizontal className="size-4 text-muted-foreground" />
              <span className="sr-only">More options</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href={`/documents/${document.id}`}>
                <ExternalLink className="mr-2 size-4" />
                Open
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem 
              className="text-destructive focus:text-destructive"
              onClick={(e) => {
                e.preventDefault()
                handleDelete()
              }}
            >
              <Trash2 className="mr-2 size-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      
      <div className="rounded-lg bg-muted/50 px-4 py-3">
        <p className="text-xs text-muted-foreground">
          Click to open and start editing
        </p>
      </div>
    </Link>
  )
}
