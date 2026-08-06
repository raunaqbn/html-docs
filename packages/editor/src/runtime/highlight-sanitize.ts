/** Remove editor-only highlight wrappers while preserving their contents. */
export function stripEditorHighlights(html: string): string {
  return html.replace(
    /<mark\b[^>]*\bclass\s*=\s*["'][^"']*\b(?:comment-highlight|line-highlight)\b[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi,
    '$1',
  )
}

