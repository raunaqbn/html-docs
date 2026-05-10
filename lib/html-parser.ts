import { randomUUID } from 'crypto'

export interface ParsedDocument {
  shellHtml: string
  regions: Record<string, string>
}

// Selector for elements that should be editable
const EDITABLE_SELECTORS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'span',
  'li', 'td', 'th',
  'blockquote', 'figcaption',
  'a', 'label', 'button'
]

// Block-level elements that should be treated as single editable regions
// even if they contain nested elements (like <pre> with <code> inside)
const BLOCK_EDITABLE_SELECTORS = [
  'pre', 'code'
]

// Dangerous attributes to remove
const DANGEROUS_ATTRS = [
  'onerror', 'onload', 'onclick', 'onmouseover', 'onmouseout',
  'onmousedown', 'onmouseup', 'onkeydown', 'onkeyup', 'onkeypress',
  'onfocus', 'onblur', 'onchange', 'onsubmit', 'onreset'
]

/**
 * Basic HTML sanitization without DOMPurify
 * Removes script tags, iframes, and dangerous attributes
 */
function sanitizeHtml(html: string): string {
  let cleaned = html
  
  // Remove script tags and their contents
  cleaned = cleaned.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
  
  // Remove iframe tags
  cleaned = cleaned.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
  cleaned = cleaned.replace(/<iframe\b[^>]*\/>/gi, '')
  
  // Remove noscript tags
  cleaned = cleaned.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
  
  // Remove dangerous event handler attributes
  for (const attr of DANGEROUS_ATTRS) {
    const attrRegex = new RegExp(`\\s${attr}\\s*=\\s*["'][^"']*["']`, 'gi')
    cleaned = cleaned.replace(attrRegex, '')
  }
  
  // Remove javascript: URLs
  cleaned = cleaned.replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"')
  cleaned = cleaned.replace(/src\s*=\s*["']javascript:[^"']*["']/gi, '')
  
  return cleaned
}

/**
 * Parses raw HTML and extracts editable regions
 * Returns a shell HTML with placeholders and a map of region contents
 */
export function parseHtml(rawHtml: string): ParsedDocument {
  // Sanitize the HTML first
  const cleanHtml = sanitizeHtml(rawHtml)

  const regions: Record<string, string> = {}
  let shellHtml = cleanHtml
  
  // Track which parts of the document have been processed
  // to avoid double-processing nested elements
  const processedRanges: Array<{ start: number; end: number }> = []
  
  // Helper to check if a position is within a processed range
  const isWithinProcessedRange = (start: number, end: number): boolean => {
    return processedRanges.some(range => 
      (start >= range.start && start < range.end) ||
      (end > range.start && end <= range.end)
    )
  }
  
  // First pass: Handle block-level elements (like <pre>) that should be 
  // treated as single editable regions even with nested content
  for (const selector of BLOCK_EDITABLE_SELECTORS) {
    // Match opening tags for block editable elements
    // Use a more robust regex that handles nested tags
    const tagRegex = new RegExp(
      `<(${selector})([^>]*)>([\\s\\S]*?)<\\/${selector}>`,
      'gi'
    )
    
    shellHtml = shellHtml.replace(tagRegex, (match, tag, attrs, content, offset) => {
      // Skip if already marked
      if (attrs.includes('data-editable-region')) {
        return match
      }
      
      // Skip empty content
      if (!content.trim()) {
        return match
      }
      
      // Skip if this element is inside a <pre> that's already processed
      // (handles nested <code> inside <pre>)
      const lowerTag = tag.toLowerCase()
      if (lowerTag === 'code') {
        // Check if we're inside a <pre> tag by looking backwards
        const beforeMatch = shellHtml.slice(0, offset)
        const lastPreOpen = beforeMatch.lastIndexOf('<pre')
        const lastPreClose = beforeMatch.lastIndexOf('</pre')
        
        // If there's a <pre> open tag after the last </pre> close,
        // we're inside a <pre> and should skip this <code>
        if (lastPreOpen > lastPreClose && lastPreOpen >= 0) {
          return match
        }
      }
      
      // Generate a unique key for this region
      const regionKey = `region-${randomUUID().slice(0, 8)}`
      regions[regionKey] = content
      
      // Track this as processed
      processedRanges.push({ start: offset, end: offset + match.length })
      
      // Return the element with data attribute and placeholder
      return `<${tag}${attrs} data-editable-region="${regionKey}">{{${regionKey}}}</${tag}>`
    })
  }
  
  // Second pass: Handle inline editable elements
  for (const selector of EDITABLE_SELECTORS) {
    // Match opening tags for editable elements
    const tagRegex = new RegExp(
      `<(${selector})([^>]*)>([\\s\\S]*?)<\\/${selector}>`,
      'gi'
    )
    
    shellHtml = shellHtml.replace(tagRegex, (match, tag, attrs, content, offset) => {
      // Skip if it's already marked or if content is empty/whitespace only
      if (attrs.includes('data-editable-region') || !content.trim()) {
        return match
      }
      
      // Skip if this is inside a code block or pre element
      // by checking if parent contains data-editable-region already
      const beforeMatch = shellHtml.slice(Math.max(0, offset - 500), offset)
      const afterMatch = shellHtml.slice(offset + match.length, offset + match.length + 500)
      
      // Check if we're inside a <pre> or <code> that's already been processed
      if (beforeMatch.includes('data-editable-region') && 
          !afterMatch.includes('</pre>') && 
          !afterMatch.includes('</code>')) {
        // Might be inside, but this check is imperfect
        // Let's do a more thorough check
        const lastPreOpen = beforeMatch.lastIndexOf('<pre')
        const lastPreClose = beforeMatch.lastIndexOf('</pre')
        if (lastPreOpen > lastPreClose) {
          return match // Inside a pre tag
        }
      }
      
      // Skip elements that contain other editable elements (like divs containing paragraphs)
      const hasNestedEditable = EDITABLE_SELECTORS.some(sel => 
        new RegExp(`<${sel}[\\s>]`, 'i').test(content)
      )
      
      if (hasNestedEditable) {
        return match
      }
      
      // Skip if content contains already-marked regions (placeholders)
      if (content.includes('{{region-')) {
        return match
      }
      
      // Generate a unique key for this region
      const regionKey = `region-${randomUUID().slice(0, 8)}`
      regions[regionKey] = content.trim()
      
      // Return the element with data attribute and placeholder
      return `<${tag}${attrs} data-editable-region="${regionKey}">{{${regionKey}}}</${tag}>`
    })
  }
  
  return {
    shellHtml,
    regions
  }
}

/**
 * Reconstructs full HTML from shell and regions
 */
export function reconstructHtml(
  shellHtml: string, 
  regions: Record<string, string>
): string {
  let html = shellHtml
  
  for (const [key, content] of Object.entries(regions)) {
    html = html.replace(`{{${key}}}`, content)
  }
  
  return html
}

/**
 * Extracts title from HTML document
 */
export function extractTitle(html: string): string {
  // Try to find <title> tag
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  if (titleMatch?.[1]) {
    return titleMatch[1].trim()
  }
  
  // Try to find first h1
  const h1Match = html.match(/<h1[^>]*>([^<]*)<\/h1>/i)
  if (h1Match?.[1]) {
    return h1Match[1].trim()
  }
  
  // Default title
  return 'Untitled Document'
}
