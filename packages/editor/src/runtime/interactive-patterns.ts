/**
 * Native implementations for common interactive HTML patterns
 * These replace JavaScript functionality that would normally be stripped from imported HTML
 */

export interface PatternCleanup {
  name: string
  cleanup: () => void
}

/**
 * Is this element inside a widget driven by the document's own live
 * JavaScript (a Leaflet map today; anything similar tomorrow)? Native
 * patterns exist to stand in for STRIPPED scripts — when a widget's real
 * code is running, a pattern must not hijack its pointer events. E.g. a
 * Leaflet container carries the class `leaflet-touch-zoom`, which matches
 * the lightbox pattern's `[class*="zoom"]` selector, so every click on the
 * map used to preventDefault and open a tile image in the lightbox.
 *
 * Must be checked at EVENT time, not wiring time: these widgets build
 * their DOM (and classes) asynchronously, after patterns initialize.
 */
const LIVE_WIDGET_SELECTOR = '.leaflet-container'
function insideLiveWidget(el: unknown): boolean {
  return !!(
    el instanceof Element &&
    typeof el.closest === 'function' &&
    el.closest(LIVE_WIDGET_SELECTOR)
  )
}

/**
 * Initialize all interactive patterns on a Shadow DOM
 * Returns cleanup functions to call on unmount
 */
export function initializeInteractivePatterns(shadowRoot: ShadowRoot): PatternCleanup[] {
  const cleanups: PatternCleanup[] = []

  // Initialize each pattern
  cleanups.push(initializeAccordions(shadowRoot))
  cleanups.push(initializeTabs(shadowRoot))
  cleanups.push(initializeCountdowns(shadowRoot))
  cleanups.push(initializeCopyButtons(shadowRoot))
  cleanups.push(initializeSmoothScroll(shadowRoot))
  cleanups.push(initializeBackToTop(shadowRoot))
  cleanups.push(initializeImageLightbox(shadowRoot))
  cleanups.push(initializeDropdowns(shadowRoot))
  cleanups.push(initializeTooltips(shadowRoot))
  cleanups.push(initializeCollapsibles(shadowRoot))
  cleanups.push(initializeCarousels(shadowRoot))
  cleanups.push(initializeProgressBars(shadowRoot))
  cleanups.push(initializeToggleSwitches(shadowRoot))
  cleanups.push(initializeHtmlVideos(shadowRoot))

  return cleanups.filter(c => c.cleanup !== null)
}

/**
 * Upgrade the portable <html-video><video …></video></html-video> fallback
 * into the live HTML Docs player. Raw HTML consumers still see the nested
 * MP4; the editor and published-site runtime get deterministic HTML,
 * captions, transcript, chapters, and audio-clock seeking.
 */
function initializeHtmlVideos(shadowRoot: ShadowRoot): PatternCleanup {
  const players = Array.from(shadowRoot.querySelectorAll<HTMLElement>('html-video[data-player-url]'))
  const frames: HTMLIFrameElement[] = []
  players.forEach((player) => {
    if (player.querySelector('iframe[data-html-video-player]')) return
    const playerUrl = player.dataset.playerUrl
    if (!playerUrl) return
    const fallback = player.querySelector<HTMLElement>('video')
    const frame = document.createElement('iframe')
    frame.dataset.htmlVideoPlayer = 'true'
    frame.title = fallback?.getAttribute('aria-label') || 'HTML Docs video'
    frame.src = playerUrl
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('allow', 'fullscreen; autoplay')
    frame.setAttribute('loading', 'lazy')
    frame.style.cssText = 'display:block;width:100%;aspect-ratio:16/9;border:0;border-radius:12px;background:#000'
    frame.addEventListener('load', () => {
      if (fallback) fallback.style.display = 'none'
    }, { once: true })
    player.appendChild(frame)
    frames.push(frame)
  })
  return {
    name: 'html-videos',
    cleanup: () => {
      frames.forEach((frame) => {
        const fallback = frame.parentElement?.querySelector<HTMLElement>('video')
        if (fallback) fallback.style.display = ''
        frame.remove()
      })
    },
  }
}

/**
 * Accordion/Collapsible Sections
 * Detects: [data-accordion], .accordion, details/summary, elements with expand/collapse buttons
 */
function initializeAccordions(shadowRoot: ShadowRoot): PatternCleanup {
  const accordions = shadowRoot.querySelectorAll(
    '[data-accordion], .accordion, [class*="accordion"], [data-collapse], [class*="collapsible"]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  accordions.forEach((accordion) => {
    // Find accordion headers/triggers
    const triggers = accordion.querySelectorAll(
      '[data-accordion-trigger], [data-toggle], .accordion-header, .accordion-trigger, ' +
      '[class*="accordion-head"], [class*="accordion-title"], [aria-expanded]'
    )

    triggers.forEach((trigger) => {
      const handler = (e: Event) => {
        e.preventDefault()
        
        // Find the content panel
        let content: Element | null = null
        
        // Check for aria-controls
        const controlsId = trigger.getAttribute('aria-controls')
        if (controlsId) {
          content = shadowRoot.getElementById(controlsId)
        }
        
        // Check for data-target
        const targetSelector = trigger.getAttribute('data-target') || trigger.getAttribute('href')
        if (!content && targetSelector) {
          content = shadowRoot.querySelector(targetSelector)
        }
        
        // Check for next sibling
        if (!content) {
          content = trigger.nextElementSibling
        }
        
        if (content) {
          const isExpanded = trigger.getAttribute('aria-expanded') === 'true'
          
          // Toggle state
          trigger.setAttribute('aria-expanded', String(!isExpanded))
          
          // Toggle visibility
          if (isExpanded) {
            (content as HTMLElement).style.display = 'none'
            content.setAttribute('aria-hidden', 'true')
          } else {
            (content as HTMLElement).style.display = ''
            content.setAttribute('aria-hidden', 'false')
          }
          
          // Toggle classes
          trigger.classList.toggle('active')
          trigger.classList.toggle('expanded')
          content.classList.toggle('active')
          content.classList.toggle('expanded')
          content.classList.toggle('show')
        }
      }

      trigger.addEventListener('click', handler)
      clickHandlers.push({ el: trigger, handler })
    })
  })

  // Also handle native details/summary elements (enhance them)
  const detailsElements = shadowRoot.querySelectorAll('details')
  detailsElements.forEach((details) => {
    const summary = details.querySelector('summary')
    if (summary) {
      // Add smooth animation
      const content = Array.from(details.children).find(child => child !== summary) as HTMLElement
      if (content) {
        content.style.transition = 'max-height 0.3s ease, opacity 0.3s ease'
      }
    }
  })

  return {
    name: 'accordions',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Tab Interfaces
 * Detects: [role="tablist"], .tabs, .tab-container, elements with tab structure
 */
function initializeTabs(shadowRoot: ShadowRoot): PatternCleanup {
  const tabContainers = shadowRoot.querySelectorAll(
    '[role="tablist"], .tabs, .tab-container, [class*="tabs"], [data-tabs]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  tabContainers.forEach((container) => {
    const tabs = container.querySelectorAll(
      '[role="tab"], .tab, [class*="tab-item"], [class*="tab-link"], [data-tab]'
    )

    // Find tab panels - might be siblings or in a separate container
    const parent = container.parentElement
    let panelContainer = parent?.querySelector(
      '[class*="tab-content"], [class*="tab-panel"], .tab-panes'
    ) || parent

    tabs.forEach((tab, index) => {
      const handler = (e: Event) => {
        e.preventDefault()

        // Deactivate all tabs
        tabs.forEach((t) => {
          t.classList.remove('active', 'selected')
          t.setAttribute('aria-selected', 'false')
        })

        // Activate clicked tab
        tab.classList.add('active', 'selected')
        tab.setAttribute('aria-selected', 'true')

        // Find and show corresponding panel
        const panelId = tab.getAttribute('aria-controls') || 
                       tab.getAttribute('data-target') || 
                       tab.getAttribute('href')?.replace('#', '')

        // Hide all panels
        const panels = panelContainer?.querySelectorAll(
          '[role="tabpanel"], .tab-pane, .tab-panel, [class*="tab-content"] > *'
        ) || []
        
        panels.forEach((panel, pIndex) => {
          const panelEl = panel as HTMLElement
          if (panelId && panel.id === panelId) {
            panelEl.style.display = ''
            panelEl.classList.add('active', 'show')
            panel.setAttribute('aria-hidden', 'false')
          } else if (!panelId && pIndex === index) {
            panelEl.style.display = ''
            panelEl.classList.add('active', 'show')
            panel.setAttribute('aria-hidden', 'false')
          } else {
            panelEl.style.display = 'none'
            panelEl.classList.remove('active', 'show')
            panel.setAttribute('aria-hidden', 'true')
          }
        })
      }

      tab.addEventListener('click', handler)
      clickHandlers.push({ el: tab, handler })
    })

    // Initialize: show first tab's content
    if (tabs.length > 0) {
      const firstTab = tabs[0] as HTMLElement
      firstTab.click()
    }
  })

  return {
    name: 'tabs',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Countdown Timers
 * Detects: [data-countdown], .countdown, elements with DAYS/HOURS/MIN/SEC
 */
function initializeCountdowns(shadowRoot: ShadowRoot): PatternCleanup {
  // Find countdown containers
  const countdownContainers = shadowRoot.querySelectorAll(
    '[class*="countdown"], [id*="countdown"], [data-countdown]'
  )

  // Also detect by content structure
  const potentialCountdowns: Element[] = []
  shadowRoot.querySelectorAll('*').forEach((el) => {
    const text = el.textContent?.toUpperCase() || ''
    if (
      (text.includes('DAYS') || text.includes('DAY')) &&
      (text.includes('HOURS') || text.includes('HRS') || text.includes('HOUR')) &&
      (text.includes('MIN') || text.includes('MINUTES'))
    ) {
      let container = el
      while (container.parentElement && container.parentElement.tagName !== 'BODY') {
        const parent = container.parentElement
        const parentText = parent.textContent?.toUpperCase() || ''
        if (parentText.includes('DAYS') && parentText.includes('HOURS')) {
          container = parent
        } else {
          break
        }
      }
      if (!potentialCountdowns.includes(container)) {
        potentialCountdowns.push(container)
      }
    }
  })

  const allCountdowns = [...Array.from(countdownContainers), ...potentialCountdowns]
  
  if (allCountdowns.length === 0) {
    return { name: 'countdowns', cleanup: () => {} }
  }

  // Find target date
  let targetDate: Date | null = null

  allCountdowns.forEach((container) => {
    if (targetDate) return

    // Check data attributes first
    const dataDate = container.getAttribute('data-date') ||
                    container.getAttribute('data-target') ||
                    container.getAttribute('data-countdown-date') ||
                    container.getAttribute('data-countdown')
    if (dataDate) {
      const parsed = new Date(dataDate)
      if (!isNaN(parsed.getTime())) {
        targetDate = parsed
        return
      }
    }

    // Parse from text content
    const text = container.textContent || ''
    
    // Various date patterns
    const patterns = [
      /(\w+day),?\s+(\w+)\s+(\d{1,2}),?\s+(\d{4})/i, // "Thursday, May 21, 2026"
      /(\w+)\s+(\d{1,2}),?\s+(\d{4})/i, // "May 21, 2026"
      /(\d{1,2})\s+(\w+)\s+(\d{4})/i, // "21 May 2026"
      /(\d{4})-(\d{2})-(\d{2})/, // "2026-05-21"
    ]

    for (const pattern of patterns) {
      const match = text.match(pattern)
      if (match) {
        // Try to also get time
        const timeMatch = text.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i)
        let dateStr = match[0]
        if (timeMatch) {
          dateStr += ' ' + timeMatch[0]
        }
        
        const parsed = new Date(dateStr)
        if (!isNaN(parsed.getTime()) && parsed > new Date()) {
          targetDate = parsed
          break
        }
      }
    }
  })

  if (!targetDate) {
    return { name: 'countdowns', cleanup: () => {} }
  }

  const updateCountdown = () => {
    if (!targetDate) return

    const now = new Date()
    const diff = targetDate.getTime() - now.getTime()

    if (diff <= 0) return

    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((diff % (1000 * 60)) / 1000)

    allCountdowns.forEach((container) => {
      // Find number elements (those showing "--" or numbers)
      const numberEls = Array.from(container.querySelectorAll('*')).filter((el) => {
        const text = el.textContent?.trim() || ''
        return /^(--|\d{1,3})$/.test(text) && el.children.length === 0
      })

      if (numberEls.length >= 4) {
        const updateEl = (el: Element, value: number) => {
          const newVal = String(value).padStart(2, '0')
          if (el.textContent !== newVal) {
            el.textContent = newVal
          }
        }
        updateEl(numberEls[0], days)
        updateEl(numberEls[1], hours)
        updateEl(numberEls[2], minutes)
        updateEl(numberEls[3], seconds)
      }
    })
  }

  updateCountdown()
  const interval = setInterval(updateCountdown, 1000)

  return {
    name: 'countdowns',
    cleanup: () => clearInterval(interval)
  }
}

/**
 * Copy to Clipboard Buttons
 * Detects: [data-copy], [data-clipboard], .copy-btn, buttons near code blocks
 */
function initializeCopyButtons(shadowRoot: ShadowRoot): PatternCleanup {
  const copyButtons = shadowRoot.querySelectorAll(
    '[data-copy], [data-clipboard], [data-clipboard-text], ' +
    '.copy-btn, .copy-button, [class*="copy"], ' +
    'button[class*="clipboard"], [aria-label*="copy" i]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  copyButtons.forEach((btn) => {
    const handler = async (e: Event) => {
      e.preventDefault()

      let textToCopy = ''

      // Check data attributes
      textToCopy = btn.getAttribute('data-clipboard-text') ||
                   btn.getAttribute('data-copy') ||
                   btn.getAttribute('data-clipboard-target') || ''

      // If data-clipboard-target is a selector, get that element's text
      if (textToCopy.startsWith('#') || textToCopy.startsWith('.')) {
        const targetEl = shadowRoot.querySelector(textToCopy)
        if (targetEl) {
          textToCopy = targetEl.textContent || ''
        }
      }

      // If no explicit target, look for adjacent code block
      if (!textToCopy) {
        const parent = btn.parentElement
        const codeBlock = parent?.querySelector('pre, code') ||
                         parent?.previousElementSibling?.querySelector('pre, code') ||
                         parent?.nextElementSibling?.querySelector('pre, code')
        if (codeBlock) {
          textToCopy = codeBlock.textContent || ''
        }
      }

      if (textToCopy) {
        try {
          await navigator.clipboard.writeText(textToCopy)
          
          // Visual feedback
          const originalText = btn.textContent
          const originalHtml = btn.innerHTML
          
          btn.textContent = 'Copied!'
          btn.classList.add('copied')
          
          setTimeout(() => {
            btn.innerHTML = originalHtml
            if (!originalHtml.includes('<')) {
              btn.textContent = originalText
            }
            btn.classList.remove('copied')
          }, 2000)
        } catch (err) {
          console.error('Failed to copy:', err)
        }
      }
    }

    btn.addEventListener('click', handler)
    clickHandlers.push({ el: btn, handler })
  })

  return {
    name: 'copyButtons',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Smooth Scroll Navigation
 * Detects: anchor links with hash hrefs, [data-scroll]
 */
function initializeSmoothScroll(shadowRoot: ShadowRoot): PatternCleanup {
  const smoothScrollLinks = shadowRoot.querySelectorAll(
    'a[href^="#"], [data-scroll], [data-smooth-scroll]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  smoothScrollLinks.forEach((link) => {
    const handler = (e: Event) => {
      const href = link.getAttribute('href') || link.getAttribute('data-scroll')
      if (!href || !href.startsWith('#')) return

      const targetId = href.slice(1)
      const targetEl = shadowRoot.getElementById(targetId) ||
                      shadowRoot.querySelector(`[name="${targetId}"]`)

      if (targetEl) {
        e.preventDefault()
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }

    link.addEventListener('click', handler)
    clickHandlers.push({ el: link, handler })
  })

  return {
    name: 'smoothScroll',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Back to Top Buttons
 * Detects: .back-to-top, #back-to-top, [data-back-to-top]
 */
function initializeBackToTop(shadowRoot: ShadowRoot): PatternCleanup {
  const backToTopBtns = shadowRoot.querySelectorAll(
    '.back-to-top, #back-to-top, [data-back-to-top], ' +
    '[class*="back-to-top"], [class*="scroll-top"], [aria-label*="top" i]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  backToTopBtns.forEach((btn) => {
    const handler = (e: Event) => {
      e.preventDefault()
      
      // Find the scrollable container
      let scrollContainer: Element | Window = window
      let parent = shadowRoot.host.parentElement
      while (parent) {
        const style = getComputedStyle(parent)
        if (style.overflow === 'auto' || style.overflow === 'scroll' ||
            style.overflowY === 'auto' || style.overflowY === 'scroll') {
          scrollContainer = parent
          break
        }
        parent = parent.parentElement
      }

      if (scrollContainer === window) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        (scrollContainer as Element).scrollTo({ top: 0, behavior: 'smooth' })
      }
    }

    btn.addEventListener('click', handler)
    clickHandlers.push({ el: btn, handler })
  })

  return {
    name: 'backToTop',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Image Lightbox/Modal
 * Detects: [data-lightbox], .lightbox, images with zoom capability
 */
function initializeImageLightbox(shadowRoot: ShadowRoot): PatternCleanup {
  const lightboxTriggers = shadowRoot.querySelectorAll(
    '[data-lightbox], [data-fancybox], [data-gallery], ' +
    'a[href$=".jpg"], a[href$=".jpeg"], a[href$=".png"], a[href$=".gif"], a[href$=".webp"], ' +
    '.lightbox, [class*="lightbox"], .zoomable, [class*="zoom"]'
  )

  let overlay: HTMLDivElement | null = null
  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  const closeLightbox = () => {
    if (overlay) {
      overlay.style.opacity = '0'
      setTimeout(() => {
        overlay?.remove()
        overlay = null
      }, 300)
    }
  }

  lightboxTriggers.forEach((trigger) => {
    const handler = (e: Event) => {
      // A live widget (Leaflet map etc.) owns its own clicks.
      if (insideLiveWidget(trigger) || insideLiveWidget(e.target)) return

      e.preventDefault()

      // Get image URL
      let imgUrl = ''
      if (trigger.tagName === 'A') {
        imgUrl = trigger.getAttribute('href') || ''
      } else if (trigger.tagName === 'IMG') {
        imgUrl = (trigger as HTMLImageElement).src
      } else {
        const img = trigger.querySelector('img')
        if (img) imgUrl = img.src
      }

      if (!imgUrl) return

      // Create lightbox overlay
      overlay = document.createElement('div')
      overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.9);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 99999;
        cursor: zoom-out;
        opacity: 0;
        transition: opacity 0.3s ease;
      `

      const img = document.createElement('img')
      img.src = imgUrl
      img.style.cssText = `
        max-width: 90vw;
        max-height: 90vh;
        object-fit: contain;
        border-radius: 4px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      `

      overlay.appendChild(img)
      overlay.addEventListener('click', closeLightbox)
      document.body.appendChild(overlay)

      // Trigger animation
      requestAnimationFrame(() => {
        if (overlay) overlay.style.opacity = '1'
      })
    }

    trigger.addEventListener('click', handler)
    clickHandlers.push({ el: trigger, handler })
  })

  // ESC key to close
  const keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeLightbox()
  }
  document.addEventListener('keydown', keyHandler)

  return {
    name: 'imageLightbox',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
      document.removeEventListener('keydown', keyHandler)
      closeLightbox()
    }
  }
}

/**
 * Dropdown Menus
 * Detects: .dropdown, [data-dropdown], [data-toggle="dropdown"]
 */
function initializeDropdowns(shadowRoot: ShadowRoot): PatternCleanup {
  const dropdownTriggers = shadowRoot.querySelectorAll(
    '[data-toggle="dropdown"], [data-dropdown], ' +
    '.dropdown-toggle, [class*="dropdown-trigger"], [aria-haspopup="true"]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []
  
  const closeAllDropdowns = () => {
    shadowRoot.querySelectorAll('.dropdown-menu, [class*="dropdown-content"]').forEach((menu) => {
      (menu as HTMLElement).style.display = 'none'
      menu.classList.remove('show', 'open', 'active')
    })
    dropdownTriggers.forEach((trigger) => {
      trigger.classList.remove('open', 'active')
      trigger.setAttribute('aria-expanded', 'false')
    })
  }

  dropdownTriggers.forEach((trigger) => {
    const handler = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()

      // Find the dropdown menu
      let menu: Element | null = null
      
      const menuId = trigger.getAttribute('aria-controls') ||
                    trigger.getAttribute('data-target')
      if (menuId) {
        menu = shadowRoot.getElementById(menuId.replace('#', ''))
      }
      
      if (!menu) {
        menu = trigger.nextElementSibling ||
               trigger.parentElement?.querySelector('.dropdown-menu, [class*="dropdown-content"]') ||
               null
      }

      if (!menu) return

      const isOpen = trigger.classList.contains('open') ||
                    trigger.getAttribute('aria-expanded') === 'true'

      // Close all first
      closeAllDropdowns()

      // Toggle current
      if (!isOpen) {
        (menu as HTMLElement).style.display = 'block'
        menu.classList.add('show', 'open', 'active')
        trigger.classList.add('open', 'active')
        trigger.setAttribute('aria-expanded', 'true')
      }
    }

    trigger.addEventListener('click', handler)
    clickHandlers.push({ el: trigger, handler })
  })

  // Close on outside click
  const outsideClickHandler = () => closeAllDropdowns()
  document.addEventListener('click', outsideClickHandler)

  return {
    name: 'dropdowns',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
      document.removeEventListener('click', outsideClickHandler)
    }
  }
}

/**
 * Tooltips
 * Detects: [data-tooltip], [title], [data-tippy-content]
 */
function initializeTooltips(shadowRoot: ShadowRoot): PatternCleanup {
  const tooltipTriggers = shadowRoot.querySelectorAll(
    '[data-tooltip], [data-tippy-content], [data-tip], ' +
    '[data-toggle="tooltip"], [class*="tooltip-trigger"]'
  )

  let activeTooltip: HTMLDivElement | null = null
  const eventHandlers: Array<{ el: Element; type: string; handler: EventListener }> = []

  const removeTooltip = () => {
    if (activeTooltip) {
      activeTooltip.remove()
      activeTooltip = null
    }
  }

  tooltipTriggers.forEach((trigger) => {
    const showTooltip = () => {
      const text = trigger.getAttribute('data-tooltip') ||
                  trigger.getAttribute('data-tippy-content') ||
                  trigger.getAttribute('data-tip') ||
                  trigger.getAttribute('title') || ''

      if (!text) return

      // Temporarily remove title to prevent native tooltip
      const originalTitle = trigger.getAttribute('title')
      if (originalTitle) {
        trigger.removeAttribute('title')
        trigger.setAttribute('data-original-title', originalTitle)
      }

      removeTooltip()

      activeTooltip = document.createElement('div')
      activeTooltip.textContent = text
      activeTooltip.style.cssText = `
        position: fixed;
        background: #1a1a1a;
        color: white;
        padding: 6px 12px;
        border-radius: 4px;
        font-size: 13px;
        z-index: 99999;
        pointer-events: none;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      `

      document.body.appendChild(activeTooltip)

      // Position tooltip
      const rect = trigger.getBoundingClientRect()
      const tooltipRect = activeTooltip.getBoundingClientRect()

      activeTooltip.style.left = `${rect.left + rect.width / 2 - tooltipRect.width / 2}px`
      activeTooltip.style.top = `${rect.top - tooltipRect.height - 8}px`
    }

    const hideTooltip = () => {
      removeTooltip()
      
      // Restore title
      const originalTitle = trigger.getAttribute('data-original-title')
      if (originalTitle) {
        trigger.setAttribute('title', originalTitle)
        trigger.removeAttribute('data-original-title')
      }
    }

    trigger.addEventListener('mouseenter', showTooltip)
    trigger.addEventListener('mouseleave', hideTooltip)
    trigger.addEventListener('focus', showTooltip)
    trigger.addEventListener('blur', hideTooltip)

    eventHandlers.push({ el: trigger, type: 'mouseenter', handler: showTooltip })
    eventHandlers.push({ el: trigger, type: 'mouseleave', handler: hideTooltip })
    eventHandlers.push({ el: trigger, type: 'focus', handler: showTooltip })
    eventHandlers.push({ el: trigger, type: 'blur', handler: hideTooltip })
  })

  return {
    name: 'tooltips',
    cleanup: () => {
      eventHandlers.forEach(({ el, type, handler }) => {
        el.removeEventListener(type, handler)
      })
      removeTooltip()
    }
  }
}

/**
 * Generic Collapsibles/Show-Hide
 * Detects: [data-toggle="collapse"], .collapsible, show/hide buttons
 */
function initializeCollapsibles(shadowRoot: ShadowRoot): PatternCleanup {
  const collapseTriggers = shadowRoot.querySelectorAll(
    '[data-toggle="collapse"], [data-bs-toggle="collapse"], ' +
    '.collapse-trigger, [class*="show-more"], [class*="read-more"], ' +
    '[class*="expand"], button[class*="toggle"]'
  )

  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  collapseTriggers.forEach((trigger) => {
    const handler = (e: Event) => {
      e.preventDefault()

      // Find target
      let target: Element | null = null
      
      const targetSelector = trigger.getAttribute('data-target') ||
                            trigger.getAttribute('data-bs-target') ||
                            trigger.getAttribute('href')
      
      if (targetSelector) {
        target = shadowRoot.querySelector(targetSelector)
      }
      
      if (!target) {
        // Look for common patterns
        target = trigger.parentElement?.querySelector('.collapse, .collapsible-content, [class*="expandable"]') ||
                trigger.nextElementSibling
      }

      if (!target) return

      const isCollapsed = target.classList.contains('collapsed') ||
                         (target as HTMLElement).style.display === 'none' ||
                         target.getAttribute('aria-hidden') === 'true'

      if (isCollapsed) {
        (target as HTMLElement).style.display = ''
        target.classList.remove('collapsed')
        target.classList.add('show', 'expanded')
        target.setAttribute('aria-hidden', 'false')
        trigger.setAttribute('aria-expanded', 'true')
        trigger.classList.add('active')
        
        // Update button text if it has show/hide text
        const showText = trigger.getAttribute('data-show-text')
        const hideText = trigger.getAttribute('data-hide-text')
        if (hideText) trigger.textContent = hideText
      } else {
        (target as HTMLElement).style.display = 'none'
        target.classList.add('collapsed')
        target.classList.remove('show', 'expanded')
        target.setAttribute('aria-hidden', 'true')
        trigger.setAttribute('aria-expanded', 'false')
        trigger.classList.remove('active')
        
        const showText = trigger.getAttribute('data-show-text')
        if (showText) trigger.textContent = showText
      }
    }

    trigger.addEventListener('click', handler)
    clickHandlers.push({ el: trigger, handler })
  })

  return {
    name: 'collapsibles',
    cleanup: () => {
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Image Carousels/Sliders
 * Detects: .carousel, .slider, .swiper, [data-carousel]
 */
function initializeCarousels(shadowRoot: ShadowRoot): PatternCleanup {
  const carousels = shadowRoot.querySelectorAll(
    '.carousel, .slider, .swiper, [data-carousel], ' +
    '[class*="carousel"], [class*="slider"], [class*="slideshow"]'
  )

  const intervals: NodeJS.Timeout[] = []
  const clickHandlers: Array<{ el: Element; handler: EventListener }> = []

  carousels.forEach((carousel) => {
    // Find slides
    const slidesContainer = carousel.querySelector(
      '.carousel-inner, .slides, .swiper-wrapper, [class*="slides"]'
    ) || carousel

    const slides = Array.from(slidesContainer.children).filter(
      (child) => child.classList.contains('carousel-item') ||
                child.classList.contains('slide') ||
                child.classList.contains('swiper-slide') ||
                child.tagName === 'LI' ||
                child.tagName === 'DIV'
    )

    if (slides.length <= 1) return

    let currentIndex = 0

    const showSlide = (index: number) => {
      if (index < 0) index = slides.length - 1
      if (index >= slides.length) index = 0
      currentIndex = index

      slides.forEach((slide, i) => {
        const slideEl = slide as HTMLElement
        if (i === currentIndex) {
          slideEl.style.display = ''
          slideEl.classList.add('active')
          slide.setAttribute('aria-hidden', 'false')
        } else {
          slideEl.style.display = 'none'
          slideEl.classList.remove('active')
          slide.setAttribute('aria-hidden', 'true')
        }
      })

      // Update indicators
      const indicators = carousel.querySelectorAll(
        '.carousel-indicators li, .carousel-indicators button, ' +
        '.dots button, .dots span, [class*="indicator"]'
      )
      indicators.forEach((ind, i) => {
        if (i === currentIndex) {
          ind.classList.add('active')
          ind.setAttribute('aria-current', 'true')
        } else {
          ind.classList.remove('active')
          ind.removeAttribute('aria-current')
        }
      })
    }

    // Initialize
    showSlide(0)

    // Find and setup controls
    const prevBtn = carousel.querySelector(
      '.carousel-control-prev, .prev, [class*="prev"], [data-slide="prev"]'
    )
    const nextBtn = carousel.querySelector(
      '.carousel-control-next, .next, [class*="next"], [data-slide="next"]'
    )

    if (prevBtn) {
      const handler = (e: Event) => {
        e.preventDefault()
        showSlide(currentIndex - 1)
      }
      prevBtn.addEventListener('click', handler)
      clickHandlers.push({ el: prevBtn, handler })
    }

    if (nextBtn) {
      const handler = (e: Event) => {
        e.preventDefault()
        showSlide(currentIndex + 1)
      }
      nextBtn.addEventListener('click', handler)
      clickHandlers.push({ el: nextBtn, handler })
    }

    // Setup indicators
    const indicators = carousel.querySelectorAll(
      '.carousel-indicators li, .carousel-indicators button, ' +
      '.dots button, .dots span, [class*="indicator"]'
    )
    indicators.forEach((ind, i) => {
      const handler = (e: Event) => {
        e.preventDefault()
        showSlide(i)
      }
      ind.addEventListener('click', handler)
      clickHandlers.push({ el: ind, handler })
    })

    // Auto-play if configured
    const autoplay = carousel.getAttribute('data-autoplay') !== 'false' &&
                    carousel.getAttribute('data-ride') !== 'false'
    const interval = parseInt(carousel.getAttribute('data-interval') || '5000', 10)

    if (autoplay && interval > 0) {
      const autoplayInterval = setInterval(() => {
        showSlide(currentIndex + 1)
      }, interval)
      intervals.push(autoplayInterval)
    }
  })

  return {
    name: 'carousels',
    cleanup: () => {
      intervals.forEach(clearInterval)
      clickHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('click', handler)
      })
    }
  }
}

/**
 * Animated Progress Bars
 * Detects: .progress-bar, [data-progress], [role="progressbar"]
 */
function initializeProgressBars(shadowRoot: ShadowRoot): PatternCleanup {
  const progressBars = shadowRoot.querySelectorAll(
    '.progress-bar, [data-progress], [role="progressbar"], ' +
    '[class*="progress-bar"], [class*="progressbar"]'
  )

  progressBars.forEach((bar) => {
    const barEl = bar as HTMLElement
    
    // Get target value
    const targetValue = parseInt(
      bar.getAttribute('data-progress') ||
      bar.getAttribute('aria-valuenow') ||
      bar.getAttribute('data-value') ||
      barEl.style.width ||
      '0',
      10
    )

    if (isNaN(targetValue)) return

    // Animate from 0 to target
    barEl.style.width = '0%'
    barEl.style.transition = 'width 1s ease-out'

    // Use IntersectionObserver to trigger animation when visible
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setTimeout(() => {
            barEl.style.width = `${targetValue}%`
          }, 100)
          observer.disconnect()
        }
      })
    }, { threshold: 0.1 })

    observer.observe(bar)
  })

  return {
    name: 'progressBars',
    cleanup: () => {}
  }
}

/**
 * Toggle Switches
 * Detects: .toggle, [type="checkbox"] styled as switch, [data-toggle="switch"]
 */
function initializeToggleSwitches(shadowRoot: ShadowRoot): PatternCleanup {
  const toggles = shadowRoot.querySelectorAll(
    '.toggle-switch, [data-toggle="switch"], ' +
    '.switch input[type="checkbox"], [class*="toggle"] input[type="checkbox"]'
  )

  const changeHandlers: Array<{ el: Element; handler: EventListener }> = []

  toggles.forEach((toggle) => {
    const handler = () => {
      const input = toggle as HTMLInputElement
      const parent = toggle.parentElement
      
      if (input.checked) {
        parent?.classList.add('active', 'checked', 'on')
        parent?.classList.remove('off')
      } else {
        parent?.classList.remove('active', 'checked', 'on')
        parent?.classList.add('off')
      }

      // Dispatch custom event for any listeners
      toggle.dispatchEvent(new CustomEvent('toggle', {
        bubbles: true,
        detail: { checked: input.checked }
      }))
    }

    toggle.addEventListener('change', handler)
    changeHandlers.push({ el: toggle, handler })
  })

  return {
    name: 'toggleSwitches',
    cleanup: () => {
      changeHandlers.forEach(({ el, handler }) => {
        el.removeEventListener('change', handler)
      })
    }
  }
}
