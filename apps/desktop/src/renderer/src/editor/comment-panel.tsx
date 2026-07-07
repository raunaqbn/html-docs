import { useCallback, useEffect, useState } from 'react'
import { buildCommentTree, type Comment, type DbCommentRow } from '@html-docs/editor/model/comment-shape'
import { Check, MessageSquare, Reply, Trash2, X } from 'lucide-react'

export function CommentPanel({
  docId,
  activeCommentId,
  onActivate,
  onClose,
  onRowsChanged,
}: {
  docId: string
  activeCommentId: string | null
  onActivate: (commentId: string) => void
  onClose: () => void
  /** Parent keeps highlight props in sync with the flat rows. */
  onRowsChanged: (rows: DbCommentRow[]) => void
}) {
  const [tree, setTree] = useState<Comment[]>([])
  const [showResolved, setShowResolved] = useState(false)
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')

  const refresh = useCallback(() => {
    void window.htmldocs.comments.list(docId).then((rows) => {
      onRowsChanged(rows)
      setTree(buildCommentTree(rows))
    })
  }, [docId, onRowsChanged])

  useEffect(refresh, [refresh])
  useEffect(
    () =>
      window.htmldocs.comments.onChanged((changed) => {
        if (changed === docId) refresh()
      }),
    [docId, refresh],
  )

  const visible = tree.filter((c) => showResolved || !c.resolved)

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-muted/40">
      <div className="flex h-10 items-center justify-between border-b border-border px-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <MessageSquare size={14} /> Comments
        </span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
            />
            resolved
          </label>
          <button title="Close" className="rounded p-1 hover:bg-muted" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {visible.length === 0 && (
          <p className="px-2 py-4 text-xs text-muted-foreground">
            No comments yet. Select text in the document and right-click to
            add one.
          </p>
        )}
        {visible.map((c) => (
          <CommentCard
            key={c.id}
            comment={c}
            active={c.id === activeCommentId}
            onActivate={() => onActivate(c.id)}
            onResolve={() => void window.htmldocs.comments.toggleResolved(docId, c.id)}
            onDelete={() => {
              if (confirm('Delete this comment thread?')) {
                void window.htmldocs.comments.remove(docId, c.id)
              }
            }}
            onReply={() => {
              setReplyTo(c.id)
              setReplyText('')
            }}
          />
        ))}
      </div>

      {replyTo && (
        <div className="border-t border-border p-2">
          <textarea
            autoFocus
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Reply…"
            className="h-16 w-full resize-none rounded-md border border-border bg-card p-2 text-xs outline-none"
          />
          <div className="mt-1 flex justify-end gap-2">
            <button
              className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
              onClick={() => setReplyTo(null)}
            >
              Cancel
            </button>
            <button
              className="rounded bg-accent px-2 py-1 text-xs font-medium text-accent-foreground disabled:opacity-50"
              disabled={!replyText.trim()}
              onClick={() => {
                const parent = tree.find((c) => c.id === replyTo)
                void window.htmldocs.comments
                  .create(docId, {
                    regionKey: parent?.region_key ?? '',
                    content: replyText.trim(),
                    parentId: replyTo,
                  })
                  .then(() => setReplyTo(null))
              }}
            >
              Reply
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}

function CommentCard({
  comment,
  active,
  onActivate,
  onResolve,
  onDelete,
  onReply,
}: {
  comment: Comment
  active: boolean
  onActivate: () => void
  onResolve: () => void
  onDelete: () => void
  onReply: () => void
}) {
  return (
    <div
      onClick={onActivate}
      className={`group mb-2 cursor-pointer rounded-md border p-2 ${
        active ? 'border-accent bg-accent-soft/40' : 'border-border bg-card'
      } ${comment.resolved ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold">
          {comment.author_name}
          {comment.author_type === 'agent' && (
            <span className="ml-1 rounded bg-accent-soft px-1 text-[10px] text-clay">agent</span>
          )}
        </span>
        <div className="hidden shrink-0 items-center gap-1 group-hover:flex">
          <button
            title={comment.resolved ? 'Unresolve' : 'Resolve'}
            className="rounded p-1 hover:bg-muted"
            onClick={(e) => {
              e.stopPropagation()
              onResolve()
            }}
          >
            <Check size={12} />
          </button>
          <button
            title="Reply"
            className="rounded p-1 hover:bg-muted"
            onClick={(e) => {
              e.stopPropagation()
              onReply()
            }}
          >
            <Reply size={12} />
          </button>
          <button
            title="Delete thread"
            className="rounded p-1 hover:bg-muted"
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      {comment.selected_text && (
        <div className="mt-1 truncate border-l-2 border-accent/50 pl-1.5 text-[11px] italic text-muted-foreground">
          “{comment.selected_text}”
        </div>
      )}
      <p className="mt-1 whitespace-pre-wrap text-xs">{comment.content}</p>
      <div className="mt-1 text-[10px] text-muted-foreground">
        {new Date(comment.created_at).toLocaleString()}
      </div>
      {(comment.replies?.length ?? 0) > 0 && (
        <div className="mt-2 space-y-1.5 border-l border-border pl-2">
          {comment.replies!.map((r) => (
            <div key={r.id}>
              <span className="text-[11px] font-semibold">{r.author_name}</span>
              <p className="whitespace-pre-wrap text-xs">{r.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
