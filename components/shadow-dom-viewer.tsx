'use client'

import { useEffect, useRef, useCallback } from 'react'

interface ShadowDomViewerProps {
  html: string
  regions: Record<string, string>
  onRegionClick?: (regionKey: string, element: HTMLElement) => void
  activeRegion?: string | null
}

export function ShadowDomViewer({ 
  html, 
  regions, 
  onRegionClick,
  activeRegion 
}: ShadowDomViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const shadowRootRef = useRef<ShadowRoot | null>(null)

  // Reconstruct HTML with region content
  const getFullHtml = useCallback(() => {
    let fullHtml = html
    for (const [key, content] of Object.entries(regions)) {
      fullHtml = fullHtml.replace(`{{${key}}}`, content)
    }
    return fullHtml
  }, [html, regions])

  // Initialize Shadow DOM
  useEffect(() => {
    if (!containerRef.current) return

    // Create shadow root if it doesn't exist
    if (!shadowRootRef.current) {
      shadowRootRef.current = containerRef.current.attachShadow({ mode: 'open' })
    }

    const shadowRoot = shadowRootRef.current
    const fullHtml = getFullHtml()

    // Extract styles from the HTML to include in shadow DOM
    const styleMatch = fullHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/gi)
    const linkMatch = fullHtml.match(/<link[^>]*rel=["']stylesheet["'][^>]*>/gi)
    
    // Extract body content
    const bodyMatch = fullHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
    const bodyContent = bodyMatch ? bodyMatch[1] : fullHtml

    // Build shadow DOM content
    let shadowContent = `
      <style>
        :host {
          display: block;
          all: initial;
        }
        * {
          box-sizing: border-box;
        }
        [data-editable-region] {
          outline: 2px solid transparent;
          outline-offset: 2px;
          transition: outline-color 0.15s ease;
          cursor: pointer;
          border-radius: 2px;
        }
        [data-editable-region]:hover {
          outline-color: hsl(217 91% 60% / 0.5);
        }
        [data-editable-region].active {
          outline-color: hsl(217 91% 60%);
          background-color: hsl(217 91% 60% / 0.1);
        }
      </style>
    `
    
    // Add extracted styles
    if (styleMatch) {
      shadowContent += styleMatch.join('\n')
    }
    
    // Add link tags (note: external CSS may not load in shadow DOM)
    if (linkMatch) {
      shadowContent += linkMatch.join('\n')
    }
    
    shadowContent += `<div class="shadow-content">${bodyContent}</div>`
    
    shadowRoot.innerHTML = shadowContent

    // Add click handlers to editable regions
    const editableElements = shadowRoot.querySelectorAll('[data-editable-region]')
    editableElements.forEach((el) => {
      const regionKey = el.getAttribute('data-editable-region')
      if (regionKey) {
        el.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          onRegionClick?.(regionKey, el as HTMLElement)
        })
      }
    })

    // Update active region styling
    if (activeRegion) {
      const activeEl = shadowRoot.querySelector(`[data-editable-region="${activeRegion}"]`)
      if (activeEl) {
        activeEl.classList.add('active')
      }
    }

  }, [getFullHtml, onRegionClick, activeRegion])

  // Update active region without full re-render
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

  return (
    <div 
      ref={containerRef}
      className="min-h-[400px] w-full rounded-lg border bg-white"
    />
  )
}
