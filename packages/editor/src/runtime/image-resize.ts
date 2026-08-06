/**
 * Image resize handles for the shadow DOM editor.
 *
 * When an image inside an editable region is clicked, an overlay with
 * 8 drag handles (corners + midpoints) appears around the image,
 * Google Docs style. Dragging a handle resizes the image. Clicking
 * outside deselects.
 *
 * Usage: call `setupImageResize(shadowRoot, onSave)` once after the
 * shadow DOM is built. Returns a cleanup function.
 */

/** CSS injected into the shadow DOM for the resize UI */
export const IMAGE_RESIZE_CSS = `
  /* Selected image outline */
  img.hdocs-img-selected {
    outline: 2px solid hsl(217 91% 60%);
    outline-offset: 1px;
    cursor: default;
  }

  /* Overlay container positioned over the selected image */
  .hdocs-img-resize-overlay {
    position: absolute;
    pointer-events: none;
    z-index: 100;
    box-sizing: border-box;
  }

  /* Resize handles */
  .hdocs-img-resize-handle {
    position: absolute;
    pointer-events: auto;
    background: white;
    border: 2px solid hsl(217 91% 60%);
    border-radius: 2px;
    box-sizing: border-box;
  }

  /* Corner handles */
  .hdocs-img-resize-handle.corner {
    width: 10px;
    height: 10px;
  }

  /* Edge handles */
  .hdocs-img-resize-handle.edge {
    border-radius: 2px;
  }
  .hdocs-img-resize-handle.edge-t,
  .hdocs-img-resize-handle.edge-b {
    width: 24px;
    height: 8px;
    cursor: ns-resize;
  }
  .hdocs-img-resize-handle.edge-l,
  .hdocs-img-resize-handle.edge-r {
    width: 8px;
    height: 24px;
    cursor: ew-resize;
  }

  .hdocs-img-resize-handle.corner-tl { cursor: nwse-resize; }
  .hdocs-img-resize-handle.corner-tr { cursor: nesw-resize; }
  .hdocs-img-resize-handle.corner-bl { cursor: nesw-resize; }
  .hdocs-img-resize-handle.corner-br { cursor: nwse-resize; }

  /* Size tooltip */
  .hdocs-img-size-tooltip {
    position: absolute;
    bottom: -28px;
    left: 50%;
    transform: translateX(-50%);
    background: hsl(0 0% 15%);
    color: white;
    font-size: 11px;
    font-family: system-ui, sans-serif;
    padding: 2px 8px;
    border-radius: 4px;
    white-space: nowrap;
    pointer-events: none;
    z-index: 101;
  }
`

type SaveCallback = (regionKey: string, content: string) => void

interface Handle {
  position: string
  el: HTMLElement
}

export function setupImageResize(
  shadowRoot: ShadowRoot,
  onSave: SaveCallback,
  // Called ONCE right before a resize drag starts, and once right before
  // an image is removed via the Delete/Backspace-while-selected path.
  // Both mutate the DOM directly (inline style / element removal) and
  // persist via onSave — invisible to the browser's native undo (no
  // input event) and, before this, to the app's own structural-undo
  // stack too (nothing called pushUndo for either). Optional so callers
  // that don't care about undo (if any exist later) aren't forced to
  // pass a no-op.
  onBeforeStructuralChange?: () => void,
): () => void {
  // Selection is editor UI state, never document content. Older saves could
  // persist this class while a resize was active, leaving a permanent blue
  // outline after reload. Clear it whenever the editor wires a fresh tree.
  shadowRoot
    .querySelectorAll('img.hdocs-img-selected')
    .forEach((img) => img.classList.remove('hdocs-img-selected'))

  let selectedImg: HTMLImageElement | null = null
  let overlay: HTMLElement | null = null
  let handles: Handle[] = []
  let tooltip: HTMLElement | null = null
  let isDragging = false
  let dragHandle: Handle | null = null
  let startX = 0
  let startY = 0
  let startWidth = 0
  let startHeight = 0
  let aspectRatio = 1

  // Find the scrollable container for coordinate math. The shadow
  // content wrapper (.shadow-content) sits inside the shadow root.
  function getContentWrapper(): HTMLElement | null {
    return shadowRoot.querySelector('.shadow-content') as HTMLElement | null
  }

  /** Find the editable region that contains this element */
  function getRegion(el: HTMLElement): { key: string; el: HTMLElement } | null {
    const region = el.closest('[data-editable-region]') as HTMLElement | null
    if (!region) return null
    // Atomic HTML/SVG blocks are edited through their source dialog.
    // Resizing a nested image here would persist browser-normalized markup
    // and break that atomic source-editing contract.
    if (region.getAttribute('data-html-block') === 'true') return null
    const key = region.getAttribute('data-editable-region')
    if (!key) return null
    return { key, el: region }
  }

  /** Serialize document content without transient resize-selection UI. */
  function persistedRegionHtml(region: HTMLElement): string {
    const clone = region.cloneNode(true) as HTMLElement
    clone.querySelectorAll('img.hdocs-img-selected').forEach((img) => {
      img.classList.remove('hdocs-img-selected')
      if (!img.getAttribute('class')) img.removeAttribute('class')
    })
    return clone.innerHTML
  }

  function createOverlay() {
    overlay = document.createElement('div')
    overlay.className = 'hdocs-img-resize-overlay'

    // Create 4 corner handles
    const corners = ['tl', 'tr', 'bl', 'br']
    corners.forEach((pos) => {
      const h = document.createElement('div')
      h.className = `hdocs-img-resize-handle corner corner-${pos}`
      h.dataset.handle = pos
      overlay!.appendChild(h)
      handles.push({ position: pos, el: h })
    })

    // Create 4 edge handles
    const edges = ['t', 'b', 'l', 'r']
    edges.forEach((pos) => {
      const h = document.createElement('div')
      h.className = `hdocs-img-resize-handle edge edge-${pos}`
      h.dataset.handle = pos
      overlay!.appendChild(h)
      handles.push({ position: pos, el: h })
    })

    // Size tooltip
    tooltip = document.createElement('div')
    tooltip.className = 'hdocs-img-size-tooltip'
    overlay.appendChild(tooltip)

    return overlay
  }

  function positionOverlay() {
    if (!selectedImg || !overlay) return
    const wrapper = getContentWrapper()
    if (!wrapper) return

    const imgRect = selectedImg.getBoundingClientRect()
    const wrapperRect = wrapper.getBoundingClientRect()

    const top = imgRect.top - wrapperRect.top + wrapper.scrollTop
    const left = imgRect.left - wrapperRect.left + wrapper.scrollLeft
    const width = imgRect.width
    const height = imgRect.height

    overlay.style.top = `${top}px`
    overlay.style.left = `${left}px`
    overlay.style.width = `${width}px`
    overlay.style.height = `${height}px`

    // Position corner handles
    handles.forEach(({ position, el }) => {
      switch (position) {
        case 'tl':
          el.style.top = '-5px'; el.style.left = '-5px'
          break
        case 'tr':
          el.style.top = '-5px'; el.style.right = '-5px'
          break
        case 'bl':
          el.style.bottom = '-5px'; el.style.left = '-5px'
          break
        case 'br':
          el.style.bottom = '-5px'; el.style.right = '-5px'
          break
        case 't':
          el.style.top = '-4px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'
          break
        case 'b':
          el.style.bottom = '-4px'; el.style.left = '50%'; el.style.transform = 'translateX(-50%)'
          break
        case 'l':
          el.style.left = '-4px'; el.style.top = '50%'; el.style.transform = 'translateY(-50%)'
          break
        case 'r':
          el.style.right = '-4px'; el.style.top = '50%'; el.style.transform = 'translateY(-50%)'
          break
      }
    })

    // Update tooltip
    if (tooltip) {
      const w = Math.round(selectedImg.clientWidth)
      const h = Math.round(selectedImg.clientHeight)
      tooltip.textContent = `${w} × ${h}`
    }
  }

  function selectImage(img: HTMLImageElement) {
    deselectImage()

    const region = getRegion(img)
    if (!region) return // only resize images inside editable regions

    selectedImg = img
    img.classList.add('hdocs-img-selected')

    const wrapper = getContentWrapper()
    if (!wrapper) return

    // Ensure wrapper is positioned for absolute overlay children
    const wrapperStyle = getComputedStyle(wrapper)
    if (wrapperStyle.position === 'static') {
      wrapper.style.position = 'relative'
    }

    createOverlay()
    wrapper.appendChild(overlay!)
    positionOverlay()
  }

  function deselectImage() {
    if (selectedImg) {
      selectedImg.classList.remove('hdocs-img-selected')
      selectedImg = null
    }
    if (overlay) {
      overlay.remove()
      overlay = null
    }
    handles = []
    tooltip = null
  }

  function onMouseDown(e: MouseEvent) {
    const target = e.target as HTMLElement
    if (!target.classList.contains('hdocs-img-resize-handle')) return
    if (!selectedImg) return

    e.preventDefault()
    e.stopPropagation()

    onBeforeStructuralChange?.()
    isDragging = true
    dragHandle = handles.find((h) => h.el === target) || null
    startX = e.clientX
    startY = e.clientY
    startWidth = selectedImg.clientWidth
    startHeight = selectedImg.clientHeight
    aspectRatio = startWidth / startHeight

    document.addEventListener('mousemove', onMouseMove, true)
    document.addEventListener('mouseup', onMouseUp, true)
  }

  function onMouseMove(e: MouseEvent) {
    if (!isDragging || !selectedImg || !dragHandle) return

    e.preventDefault()
    const dx = e.clientX - startX
    const dy = e.clientY - startY
    const pos = dragHandle.position

    let newWidth = startWidth
    let newHeight = startHeight

    // Corner handles maintain aspect ratio
    if (pos === 'br') {
      newWidth = Math.max(50, startWidth + dx)
      newHeight = newWidth / aspectRatio
    } else if (pos === 'bl') {
      newWidth = Math.max(50, startWidth - dx)
      newHeight = newWidth / aspectRatio
    } else if (pos === 'tr') {
      newWidth = Math.max(50, startWidth + dx)
      newHeight = newWidth / aspectRatio
    } else if (pos === 'tl') {
      newWidth = Math.max(50, startWidth - dx)
      newHeight = newWidth / aspectRatio
    } else if (pos === 'r') {
      newWidth = Math.max(50, startWidth + dx)
      newHeight = startHeight // free width
    } else if (pos === 'l') {
      newWidth = Math.max(50, startWidth - dx)
      newHeight = startHeight
    } else if (pos === 'b') {
      newHeight = Math.max(30, startHeight + dy)
      newWidth = startWidth
    } else if (pos === 't') {
      newHeight = Math.max(30, startHeight - dy)
      newWidth = startWidth
    }

    selectedImg.style.width = `${Math.round(newWidth)}px`
    selectedImg.style.height = `${Math.round(newHeight)}px`
    // Override the max-width rule while actively resizing
    selectedImg.style.maxWidth = 'none'
    positionOverlay()
  }

  function onMouseUp(e: MouseEvent) {
    if (!isDragging || !selectedImg) return

    e.preventDefault()
    isDragging = false
    dragHandle = null

    document.removeEventListener('mousemove', onMouseMove, true)
    document.removeEventListener('mouseup', onMouseUp, true)

    // Persist: set inline width/height and save the region
    const region = getRegion(selectedImg)
    if (region) {
      // Ensure the width stays within the container
      const containerWidth = region.el.clientWidth
      const imgWidth = selectedImg.clientWidth
      if (imgWidth > containerWidth) {
        selectedImg.style.width = '100%'
        selectedImg.style.height = 'auto'
        selectedImg.style.maxWidth = ''
      }
      onSave(region.key, persistedRegionHtml(region.el))
    }

    positionOverlay()
  }

  // Click handler on the shadow root
  function onClick(e: MouseEvent) {
    const target = e.target as HTMLElement

    // If clicking a resize handle, don't deselect
    if (target.classList.contains('hdocs-img-resize-handle')) return

    // If clicking an image inside an editable region, select it
    if (target.tagName === 'IMG' && getRegion(target)) {
      e.preventDefault()
      e.stopPropagation()
      selectImage(target as HTMLImageElement)
      return
    }

    // Click outside => deselect
    if (selectedImg) {
      deselectImage()
    }
  }

  // Touch support for mobile
  function onTouchStart(e: TouchEvent) {
    const target = e.target as HTMLElement

    if (target.classList.contains('hdocs-img-resize-handle') && selectedImg) {
      e.preventDefault()
      const touch = e.touches[0]
      onBeforeStructuralChange?.()
      isDragging = true
      dragHandle = handles.find((h) => h.el === target) || null
      startX = touch.clientX
      startY = touch.clientY
      startWidth = selectedImg.clientWidth
      startHeight = selectedImg.clientHeight
      aspectRatio = startWidth / startHeight

      document.addEventListener('touchmove', onTouchMove, { passive: false })
      document.addEventListener('touchend', onTouchEnd, { passive: false })
      return
    }

    if (target.tagName === 'IMG' && getRegion(target)) {
      selectImage(target as HTMLImageElement)
      return
    }

    if (selectedImg) {
      deselectImage()
    }
  }

  function onTouchMove(e: TouchEvent) {
    if (!isDragging || !selectedImg || !dragHandle) return
    e.preventDefault()
    const touch = e.touches[0]
    // Reuse mouse logic via synthetic values
    const synth = new MouseEvent('mousemove', {
      clientX: touch.clientX,
      clientY: touch.clientY,
    })
    onMouseMove(synth)
  }

  function onTouchEnd(e: TouchEvent) {
    if (!isDragging) return
    e.preventDefault()
    const synth = new MouseEvent('mouseup', { clientX: 0, clientY: 0 })
    onMouseUp(synth)
    document.removeEventListener('touchmove', onTouchMove)
    document.removeEventListener('touchend', onTouchEnd)
  }

  // Reposition on scroll/resize
  function onScroll() {
    if (selectedImg && overlay) positionOverlay()
  }

  function onResize() {
    if (selectedImg && overlay) positionOverlay()
  }

  // Keyboard: Escape to deselect, Delete/Backspace to remove image
  function onKeyDown(e: KeyboardEvent) {
    if (!selectedImg) return

    if (e.key === 'Escape') {
      deselectImage()
      return
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      const region = getRegion(selectedImg)
      onBeforeStructuralChange?.()
      selectedImg.remove()
      deselectImage()
      if (region) {
        onSave(region.key, persistedRegionHtml(region.el))
      }
    }
  }

  // Wire up
  shadowRoot.addEventListener('click', onClick as EventListener)
  shadowRoot.addEventListener('mousedown', onMouseDown as EventListener)
  shadowRoot.addEventListener('touchstart', onTouchStart as EventListener, { passive: false })
  shadowRoot.addEventListener('keydown', onKeyDown as EventListener)

  const wrapper = getContentWrapper()
  if (wrapper) {
    wrapper.addEventListener('scroll', onScroll)
  }
  window.addEventListener('resize', onResize)

  // Cleanup
  return () => {
    deselectImage()
    shadowRoot.removeEventListener('click', onClick as EventListener)
    shadowRoot.removeEventListener('mousedown', onMouseDown as EventListener)
    shadowRoot.removeEventListener('touchstart', onTouchStart as EventListener)
    shadowRoot.removeEventListener('keydown', onKeyDown as EventListener)
    if (wrapper) wrapper.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    document.removeEventListener('mousemove', onMouseMove, true)
    document.removeEventListener('mouseup', onMouseUp, true)
    document.removeEventListener('touchmove', onTouchMove)
    document.removeEventListener('touchend', onTouchEnd)
  }
}
