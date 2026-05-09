'use client'

import { useEffect, useRef, useCallback, useState } from 'react'
import { updateRegion } from '@/lib/actions/documents'

interface CommentHighlight {
  regionKey: string
  selectedText: string
  commentId: string
}

interface ShadowDomViewerProps {
  documentId: string
  html: string
  regions: Record<string, string>
  onRegionChange?: (regionKey: string, content: string) => void
  activeRegion?: string | null
  onRegionFocus?: (regionKey: string | null) => void
  regionsWithComments?: Set<string>
  commentHighlights?: CommentHighlight[]
  readOnly?: boolean
  onContextMenu?: (event: {
    x: number
    y: number
    regionKey: string
    selectedText: string
  }) => void
  onCommentHighlightClick?: (commentId: string) => void
}

export function ShadowDomViewer({ 
  documentId,
  html, 
  regions, 
  onRegionChange,
  activeRegion,
  onRegionFocus,
  regionsWithComments = new Set(),
  commentHighlights = [],
  readOnly = false,
  onContextMenu,
  onCommentHighlightClick
}: ShadowDomViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const shadowRootRef = useRef<ShadowRoot | null>(null)
  const [isSaving, setIsSaving] = useState<string | null>(null)
  const saveTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({})
  const lastSavedContentRef = useRef<Record<string, string>>({})
  
  // Use refs for callbacks so they can be updated without rebuilding Shadow DOM
  const onRegionFocusRef = useRef(onRegionFocus)
  const onContextMenuRef = useRef(onContextMenu)
  const onCommentHighlightClickRef = useRef(onCommentHighlightClick)
  
  // Keep refs updated
  useEffect(() => {
    onRegionFocusRef.current = onRegionFocus
    onContextMenuRef.current = onContextMenu
    onCommentHighlightClickRef.current = onCommentHighlightClick
  }, [onRegionFocus, onContextMenu, onCommentHighlightClick])

  // Reconstruct HTML with region content
  const getFullHtml = useCallback(() => {
    let fullHtml = html
    for (const [key, content] of Object.entries(regions)) {
      fullHtml = fullHtml.replace(`{{${key}}}`, content)
    }
    return fullHtml
  }, [html, regions])

  // Debounced save function
  const saveRegion = useCallback(async (regionKey: string, content: string) => {
    // Skip if content hasn't changed
    if (lastSavedContentRef.current[regionKey] === content) {
      return
    }
    
    setIsSaving(regionKey)
    try {
      await updateRegion(documentId, regionKey, content)
      lastSavedContentRef.current[regionKey] = content
      onRegionChange?.(regionKey, content)
    } catch (error) {
      console.error('[v0] Failed to save region:', error)
    } finally {
      setIsSaving(null)
    }
  }, [documentId, onRegionChange])

  // Schedule a debounced save
  const scheduleSave = useCallback((regionKey: string, content: string) => {
    // Clear existing timeout
    if (saveTimeoutRef.current[regionKey]) {
      clearTimeout(saveTimeoutRef.current[regionKey])
    }
    
    // Schedule new save
    saveTimeoutRef.current[regionKey] = setTimeout(() => {
      saveRegion(regionKey, content)
    }, 500) // 500ms debounce
  }, [saveRegion])

  // Initialize Shadow DOM
  useEffect(() => {
    if (!containerRef.current) return

    // Create shadow root if it doesn't exist
    if (!shadowRootRef.current) {
      shadowRootRef.current = containerRef.current.attachShadow({ mode: 'open' })
    }

    const shadowRoot = shadowRootRef.current
    const fullHtml = getFullHtml()

    // Extract styles from the HTML (both in head and body)
    const styleMatch = fullHtml.match(/<style[^>]*>[\s\S]*?<\/style>/gi)
    
    // Extract link tags for external stylesheets
    const linkMatch = fullHtml.match(/<link[^>]*href=[^>]*>/gi)?.filter(link => 
      link.includes('stylesheet') || link.includes('.css')
    )
    
    // Extract head content for additional resources (fonts, etc.)
    const headMatch = fullHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i)
    const headContent = headMatch ? headMatch[1] : ''
    
    // Extract font-face declarations and @import rules from head
    const fontImports = headContent.match(/@import[^;]+;/gi) || []
    const fontFaceRules = headContent.match(/@font-face\s*\{[^}]+\}/gi) || []
    
    // Extract body content and its styles
    const bodyMatch = fullHtml.match(/<body([^>]*)>([\s\S]*?)<\/body>/i)
    const bodyAttributes = bodyMatch ? bodyMatch[1] : ''
    const bodyContent = bodyMatch ? bodyMatch[2] : fullHtml
    
    // Extract inline style from body tag if present
    const bodyStyleMatch = bodyAttributes.match(/style=["']([^"']*)["']/i)
    const bodyInlineStyle = bodyStyleMatch ? bodyStyleMatch[1] : ''
    
    // Extract class from body tag if present  
    const bodyClassMatch = bodyAttributes.match(/class=["']([^"']*)["']/i)
    const bodyClass = bodyClassMatch ? bodyClassMatch[1] : ''

    // Build shadow DOM content with inline editing styles
    let shadowContent = `
      <style>
        :host {
          display: block;
          width: 100%;
          overflow: hidden;
        }
        
        .shadow-content {
          width: 100%;
          overflow-wrap: break-word;
          word-wrap: break-word;
          word-break: break-word;
          position: relative;
        }
        
        /* Reset box-sizing */
        .shadow-content * {
          box-sizing: border-box;
        }
        
        /* Mobile-first responsive styles - make content adapt like a regular website */
        @media (max-width: 768px) {
          /* Force all containers to be responsive */
          .shadow-content,
          .shadow-content > *,
          .shadow-content div,
          .shadow-content section,
          .shadow-content article,
          .shadow-content main,
          .shadow-content aside,
          .shadow-content header,
          .shadow-content footer,
          .shadow-content nav {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            margin-left: 0 !important;
            margin-right: 0 !important;
            padding-left: 16px !important;
            padding-right: 16px !important;
          }
          
          /* Reset any fixed positioning */
          .shadow-content * {
            position: static !important;
            float: none !important;
            left: auto !important;
            right: auto !important;
          }
          
          /* Allow relative positioning for specific cases */
          .shadow-content [style*="position: relative"],
          .shadow-content [style*="position:relative"] {
            position: relative !important;
          }
          
          /* Force flex containers to wrap and stack */
          .shadow-content [style*="display: flex"],
          .shadow-content [style*="display:flex"] {
            flex-direction: column !important;
            flex-wrap: wrap !important;
          }
          
          /* Force grid to single column */
          .shadow-content [style*="display: grid"],
          .shadow-content [style*="display:grid"] {
            grid-template-columns: 1fr !important;
          }
          
          /* Make text readable */
          .shadow-content p,
          .shadow-content li,
          .shadow-content span,
          .shadow-content div,
          .shadow-content td,
          .shadow-content th {
            font-size: inherit !important;
            line-height: 1.5 !important;
          }
          
          /* Headings should scale */
          .shadow-content h1 {
            font-size: 1.75rem !important;
            line-height: 1.2 !important;
          }
          .shadow-content h2 {
            font-size: 1.5rem !important;
            line-height: 1.25 !important;
          }
          .shadow-content h3 {
            font-size: 1.25rem !important;
            line-height: 1.3 !important;
          }
          
          /* Tables should scroll horizontally */
          .shadow-content table {
            display: block !important;
            overflow-x: auto !important;
            -webkit-overflow-scrolling: touch !important;
          }
          
          /* Images and media */
          .shadow-content img,
          .shadow-content video,
          .shadow-content iframe,
          .shadow-content canvas,
          .shadow-content svg {
            max-width: 100% !important;
            height: auto !important;
          }
          
          /* Code blocks */
          .shadow-content pre {
            overflow-x: auto !important;
            -webkit-overflow-scrolling: touch !important;
            max-width: 100% !important;
          }
          .shadow-content code {
            word-break: break-all !important;
          }
          
          /* Hide sidebars and navigation on mobile */
          .shadow-content [class*="sidebar"],
          .shadow-content [class*="side-bar"],
          .shadow-content [class*="nav-"] {
            display: none !important;
          }
        }
        
        /* Tablet and up - less aggressive */
        @media (min-width: 769px) {
          .shadow-content img,
          .shadow-content video,
          .shadow-content iframe,
          .shadow-content svg {
            max-width: 100%;
            height: auto;
          }
          
          .shadow-content pre,
          .shadow-content code {
            white-space: pre-wrap;
            overflow-wrap: break-word;
          }
        }
        
        /* Import fonts */
        ${fontImports.join('\n')}
        ${fontFaceRules.join('\n')}
        
        /* Editable region base styles */
        [data-editable-region] {
          outline: 2px solid transparent;
          outline-offset: 2px;
          transition: outline-color 0.15s ease, background-color 0.15s ease;
          border-radius: 2px;
          min-height: 1em;
        }
        
        /* Comment highlight marks */
        mark.comment-highlight {
          background-color: #fef08a;
          border-bottom: 2px solid #eab308;
          padding: 0 2px;
          margin: 0 -2px;
          cursor: pointer;
        }
        mark.comment-highlight:hover {
          background-color: #fde047;
        }
        
        /* Hover state */
        [data-editable-region]:hover {
          outline-color: hsl(217 91% 60% / 0.3);
          background-color: hsl(217 91% 60% / 0.05);
        }
        
        /* Focused/editing state */
        [data-editable-region]:focus {
          outline-color: hsl(217 91% 60%);
          background-color: hsl(217 91% 60% / 0.08);
          outline-style: solid;
        }
        
        /* Active region (clicked but not focused) */
        [data-editable-region].active {
          outline-color: hsl(217 91% 60%);
          background-color: hsl(217 91% 60% / 0.1);
        }
        
        /* Saving indicator */
        [data-editable-region].saving {
          outline-color: hsl(45 93% 47%);
          outline-style: dashed;
        }
        
        /* Comment indicator */
        [data-editable-region].has-comments {
          position: relative;
        }
        [data-editable-region].has-comments::after {
          content: '';
          position: absolute;
          top: -4px;
          right: -4px;
          width: 10px;
          height: 10px;
          background-color: hsl(45 93% 47%);
          border-radius: 50%;
          border: 2px solid white;
          box-shadow: 0 1px 3px rgba(0,0,0,0.2);
          pointer-events: none;
        }
        [data-editable-region].has-comments:focus::after {
          background-color: hsl(217 91% 60%);
        }
        
        /* Read-only mode */
        [data-editable-region][contenteditable="false"] {
          cursor: default;
        }
        [data-editable-region][contenteditable="false"]:hover {
          outline-color: transparent;
          background-color: transparent;
        }
        
        /* Placeholder for empty regions */
        [data-editable-region]:empty::before {
          content: 'Click to edit...';
          color: hsl(215 16% 47%);
          font-style: italic;
        }
        
        /* Text selection styles - ensure text remains visible when selected */
        ::selection {
          background-color: hsl(217 91% 60% / 0.3);
          color: inherit;
        }
        ::-moz-selection {
          background-color: hsl(217 91% 60% / 0.3);
          color: inherit;
        }
        
        /* Ensure all text inside editable regions maintains color on selection */
        [data-editable-region] *::selection {
          background-color: hsl(217 91% 60% / 0.3);
          color: inherit;
        }
        [data-editable-region] *::-moz-selection {
          background-color: hsl(217 91% 60% / 0.3);
          color: inherit;
        }
      </style>
    `
    
    // Add external stylesheets (must come before other styles for proper cascade)
    if (linkMatch) {
      shadowContent = linkMatch.join('\n') + shadowContent
    }
    
    // Add extracted styles from the document
    if (styleMatch) {
      shadowContent += styleMatch.join('\n')
    }
    
    shadowContent += `<div class="shadow-content ${bodyClass}" style="${bodyInlineStyle}">${bodyContent}</div>`
    
    shadowRoot.innerHTML = shadowContent

    // Initialize lastSavedContent with current regions
    Object.entries(regions).forEach(([key, content]) => {
      lastSavedContentRef.current[key] = content
    })

    // Set up editable regions
    const editableElements = shadowRoot.querySelectorAll('[data-editable-region]')
    editableElements.forEach((el) => {
      const element = el as HTMLElement
      const regionKey = element.getAttribute('data-editable-region')
      if (!regionKey) return

      // Make contenteditable
      element.contentEditable = readOnly ? 'false' : 'true'
      
      // Handle focus
      element.addEventListener('focus', () => {
        onRegionFocusRef.current?.(regionKey)
      })
      
      // Handle blur - save on blur
      element.addEventListener('blur', () => {
        const content = element.innerHTML
        if (lastSavedContentRef.current[regionKey] !== content) {
          saveRegion(regionKey, content)
        }
      })
      
      // Handle input - schedule debounced save
      element.addEventListener('input', () => {
        const content = element.innerHTML
        scheduleSave(regionKey, content)
      })
      
      // Handle keyboard shortcuts
      element.addEventListener('keydown', (e: KeyboardEvent) => {
        // Cmd/Ctrl + B for bold
        if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
          e.preventDefault()
          document.execCommand('bold', false)
        }
        // Cmd/Ctrl + I for italic
        if ((e.metaKey || e.ctrlKey) && e.key === 'i') {
          e.preventDefault()
          document.execCommand('italic', false)
        }
        // Cmd/Ctrl + U for underline
        if ((e.metaKey || e.ctrlKey) && e.key === 'u') {
          e.preventDefault()
          document.execCommand('underline', false)
        }
        // Cmd/Ctrl + Alt + M for comment
        if ((e.metaKey || e.ctrlKey) && e.altKey && e.key === 'm') {
          e.preventDefault()
          const selection = shadowRoot.getSelection?.() || window.getSelection()
          const selectedText = selection?.toString() || ''
          if (selectedText && onContextMenuRef.current) {
            const rect = element.getBoundingClientRect()
            onContextMenuRef.current({
              x: rect.right,
              y: rect.top,
              regionKey,
              selectedText,
            })
          }
        }
        // Escape to blur
        if (e.key === 'Escape') {
          element.blur()
        }
      })

      // Prevent dragging
      element.addEventListener('dragstart', (e) => {
        e.preventDefault()
      })

      // Handle right-click context menu
      element.addEventListener('contextmenu', (e: MouseEvent) => {
        if (!onContextMenuRef.current) return
        
        e.preventDefault()
        
        // Get selected text from the shadow root
        const selection = shadowRoot.getSelection?.() || window.getSelection()
        const selectedText = selection?.toString() || ''
        
        onContextMenuRef.current({
          x: e.clientX,
          y: e.clientY,
          regionKey,
          selectedText,
        })
      })
    })

  // Only rebuild Shadow DOM when html changes (not on every regions update)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, documentId, readOnly])

  // Update comment indicators when they change
  useEffect(() => {
    if (!shadowRootRef.current) return
    
    const shadowRoot = shadowRootRef.current
    
    // Remove has-comments class from all
    shadowRoot.querySelectorAll('[data-editable-region].has-comments').forEach((el) => {
      el.classList.remove('has-comments')
    })
    
    // Add has-comments class to regions with comments
    regionsWithComments.forEach((regionKey) => {
      const el = shadowRoot.querySelector(`[data-editable-region="${regionKey}"]`)
      if (el) {
        el.classList.add('has-comments')
      }
    })
  }, [regionsWithComments])

  // Apply comment highlights when they change
  useEffect(() => {
    if (!shadowRootRef.current || commentHighlights.length === 0) return
    
    const shadowRoot = shadowRootRef.current
    
    // Remove existing highlights first
    shadowRoot.querySelectorAll('mark.comment-highlight').forEach((mark) => {
      const parent = mark.parentNode
      if (parent) {
        // Replace mark with its text content
        const text = document.createTextNode(mark.textContent || '')
        parent.replaceChild(text, mark)
        // Normalize to merge adjacent text nodes
        parent.normalize()
      }
    })
    
    // Apply new highlights
    commentHighlights.forEach(({ regionKey, selectedText, commentId }) => {
      if (!selectedText) return
      
      const el = shadowRoot.querySelector(`[data-editable-region="${regionKey}"]`) as HTMLElement
      if (!el) return
      
      // Find and wrap the selected text with a highlight mark
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null)
      let node: Text | null
      
      while ((node = walker.nextNode() as Text | null)) {
        const index = node.textContent?.indexOf(selectedText) ?? -1
        if (index !== -1 && node.textContent) {
          const before = node.textContent.slice(0, index)
          const after = node.textContent.slice(index + selectedText.length)
          
          const mark = document.createElement('mark')
          mark.className = 'comment-highlight'
          mark.setAttribute('data-comment-id', commentId)
          mark.textContent = selectedText
          
          // Add click handler
          mark.addEventListener('click', (e) => {
            e.stopPropagation()
            onCommentHighlightClickRef.current?.(commentId)
          })
          
          const parent = node.parentNode
          if (parent) {
            if (before) parent.insertBefore(document.createTextNode(before), node)
            parent.insertBefore(mark, node)
            if (after) parent.insertBefore(document.createTextNode(after), node)
            parent.removeChild(node)
          }
          break // Only highlight first occurrence
        }
      }
    })
  }, [commentHighlights])

  // Update active region styling
  useEffect(() => {
    if (!shadowRootRef.current) return
    
    const shadowRoot = shadowRootRef.current
    
    // Remove active class from all
    shadowRoot.querySelectorAll('[data-editable-region].active').forEach((el) => {
      el.classList.remove('active')
    })
    
    // Add active class to current
    if (activeRegion) {
      const activeEl = shadowRoot.querySelector(`[data-editable-region="${activeRegion}"]`)
      if (activeEl) {
        activeEl.classList.add('active')
      }
    }
  }, [activeRegion])

  // Update saving indicator
  useEffect(() => {
    if (!shadowRootRef.current) return
    
    const shadowRoot = shadowRootRef.current
    
    // Remove saving class from all
    shadowRoot.querySelectorAll('[data-editable-region].saving').forEach((el) => {
      el.classList.remove('saving')
    })
    
    // Add saving class to current
    if (isSaving) {
      const savingEl = shadowRoot.querySelector(`[data-editable-region="${isSaving}"]`)
      if (savingEl) {
        savingEl.classList.add('saving')
      }
    }
  }, [isSaving])

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      Object.values(saveTimeoutRef.current).forEach(clearTimeout)
    }
  }, [])

  return (
    <div 
      ref={containerRef}
      className="min-h-[400px] w-full overflow-hidden"
    />
  )
}
