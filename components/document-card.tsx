'use client'

import { formatDistanceToNow } from 'date-fns'
import { FileText, MoreHorizontal, Trash2, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
    <Card className="group relative transition-shadow hover:shadow-md">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
              <FileText className="size-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">{document.title}</CardTitle>
              <CardDescription>
                Updated {formatDistanceToNow(new Date(document.updated_at), { addSuffix: true })}
              </CardDescription>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                variant="ghost" 
                size="icon-sm"
                className="opacity-0 transition-opacity group-hover:opacity-100"
              >
                <MoreHorizontal className="size-4" />
                <span className="sr-only">More options</span>
              </Button>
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
                onClick={handleDelete}
              >
                <Trash2 className="mr-2 size-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <Link 
          href={`/documents/${document.id}`}
          className="block rounded-md border bg-muted/30 p-3 transition-colors hover:bg-muted/50"
        >
          <p className="text-xs text-muted-foreground">
            Click to open and edit
          </p>
        </Link>
      </CardContent>
    </Card>
  )
}
