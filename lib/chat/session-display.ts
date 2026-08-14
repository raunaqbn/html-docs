export function chatSessionTitle(value?: string): string {
  const original = value?.trim().replace(/\s+/g, ' ') || 'New chat'
  let candidate = original.replace(
    /^(?:please\s+)?(?:can|could|would|will)\s+you\s+/i,
    '',
  )
  candidate = candidate.replace(/^please\s+/i, '')

  const command = candidate.match(
    /^(?:create|make|write|draft|generate|prepare|build)\s+(?:me\s+)?(?:(?:a|an|the)\s+)?(?:(?:detailed|comprehensive|quick|short|new)\s+)?(?:(?:doc(?:ument)?|page|brief|report)\s+)?(?:(?:that|which|to|about|on|for|with)\s+)?(.+)$/i,
  )
  if (command?.[1] && !/^(?:this|that|it|with this|from this)\b/i.test(command[1])) {
    candidate = command[1]
  }

  candidate = candidate.split(/(?<=[.!?])\s+/)[0].replace(/[.!?]+$/, '')
  if (candidate.length > 72) {
    const slice = candidate.slice(0, 72)
    candidate = `${slice.slice(0, Math.max(slice.lastIndexOf(' '), 48))}…`
  }

  return candidate.charAt(0).toLocaleUpperCase() + candidate.slice(1)
}

export function matchingChatPreview(content: string, query: string): string {
  const normalizedContent = content.replace(/\s+/g, ' ').trim()
  const matchIndex = normalizedContent.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
  if (matchIndex < 0) return ''
  const start = Math.max(0, matchIndex - 45)
  const end = Math.min(normalizedContent.length, matchIndex + query.length + 90)
  return `${start > 0 ? '…' : ''}${normalizedContent.slice(start, end)}${end < normalizedContent.length ? '…' : ''}`
}
