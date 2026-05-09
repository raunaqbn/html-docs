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
  
  // Find elements matching our selectors and mark them
  for (const selector of EDITABLE_SELECTORS) {
    // Match opening tags for editable elements
    const tagRegex = new RegExp(
      `<(${selector})([^>]*)>([\\s\\S]*?)<\\/${selector}>`,
      'gi'
    )
    
    shellHtml = shellHtml.replace(tagRegex, (match, tag, attrs, content) => {
      // Skip if it's already marked or if content is empty/whitespace only
      if (attrs.includes('data-editable-region') || !content.trim()) {
        return match
      }
      
      // Skip elements that contain other editable elements (like divs containing paragraphs)
      const hasNestedEditable = EDITABLE_SELECTORS.some(sel => 
        new RegExp(`<${sel}[\\s>]`, 'i').test(content)
      )
      
      if (hasNestedEditable) {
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
