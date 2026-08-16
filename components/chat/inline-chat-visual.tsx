import {
  renderDocsmithVisual,
  type DocsmithVisualSpec,
} from '@/lib/docsmith-visuals'

export function InlineChatVisual({ spec }: { spec: DocsmithVisualSpec }) {
  let html: string
  try {
    // renderDocsmithVisual validates the spec and escapes every model-authored
    // string before producing markup. Raw model HTML never reaches the chat.
    html = renderDocsmithVisual(spec)
  } catch {
    return (
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        This visual could not be rendered. Ask Docsmith to redraw it.
      </div>
    )
  }

  return (
    <figure
      aria-label={`${spec.kind} diagram: ${spec.title}`}
      className="my-2 max-w-full overflow-hidden rounded-xl [&>[data-docsmith-visual]]:!my-0 [&>[data-docsmith-visual]]:!rounded-xl [&>[data-docsmith-visual]]:!p-4 [&>[data-docsmith-visual]]:!shadow-none"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
