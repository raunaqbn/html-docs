'use client'

import { useCallback, useEffect, useState } from 'react'
import { X, ChevronRight, ChevronLeft } from 'lucide-react'

interface TourStep {
  /** CSS selector for the element to highlight. Searches both the
   *  light DOM and the shadow root (if provided). */
  selector: string
  title: string
  description: string
  /** Which side of the target to place the tooltip. */
  position: 'top' | 'bottom' | 'left' | 'right'
}

const TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-editable-region]',
    title: 'Click anywhere to edit',
    description: 'Every block in the document is editable. Click any paragraph, heading, or list item to start typing.',
    position: 'bottom',
  },
  {
    selector: '[data-editable-region]',
    title: 'Type / for commands',
    description: 'Press / in any block to open the slash menu — add headings, lists, tables, images, code blocks, and more.',
    position: 'bottom',
  },
  {
    selector: '[data-tour="toolbar-comment"]',
    title: 'Comments',
    description: 'Select text and use the floating toolbar (or press ⌘⌥M) to leave a comment. Collaborators can reply and resolve threads.',
    position: 'bottom',
  },
  {
    selector: '[data-tour="toolbar-chat"]',
    title: 'Docsmith AI Chat',
    description: 'Ask AI to edit, rewrite, or generate content. It can propose edits, insert new blocks, and answer questions about your document.',
    position: 'bottom',
  },
  {
    selector: '[data-tour="toolbar-transcribe"]',
    title: 'Meeting Transcription',
    description: 'Record and transcribe meetings live. Refine the transcript with AI and insert structured meeting notes.',
    position: 'bottom',
  },
  {
    selector: '[data-tour="toolbar-share"]',
    title: 'Share & Collaborate',
    description: 'Share your document with a link. Collaborators can edit in real time, leave comments, and suggest changes.',
    position: 'left',
  },
  {
    selector: '[data-tour="toolbar-comment"]',
    title: 'Keyboard shortcuts',
    description: '⌘B Bold · ⌘I Italic · ⌘K Link · ⌘D Duplicate block · ⌘⇧↑↓ Move · ⌘⇧1-3 Headings · ⌘⇧8 Bullets · ⌘Z Undo · / Slash menu',
    position: 'bottom',
  },
]

const STORAGE_KEY = 'html-docs:tour-completed'

interface FeatureTourProps {
  /** The shadow root, for finding elements inside the editor. */
  shadowRoot: ShadowRoot | null
}

export function FeatureTour({ shadowRoot }: FeatureTourProps) {
  const [currentStep, setCurrentStep] = useState(0)
  const [isVisible, setIsVisible] = useState(false)
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null)

  // Only show on first visit
  useEffect(() => {
    if (typeof window === 'undefined') return
    const completed = window.localStorage.getItem(STORAGE_KEY)
    if (!completed) {
      // Small delay so the editor has time to render
      const timer = setTimeout(() => setIsVisible(true), 1500)
      return () => clearTimeout(timer)
    }
  }, [])

  // Find and highlight the target element for the current step
  useEffect(() => {
    if (!isVisible) return
    const step = TOUR_STEPS[currentStep]
    if (!step) return

    // Try light DOM first, then shadow root
    let el = document.querySelector(step.selector) as HTMLElement | null
    if (!el && shadowRoot) {
      el = shadowRoot.querySelector(step.selector) as HTMLElement | null
    }

    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      // Small delay for scroll to settle
      const timer = setTimeout(() => {
        const rect = el!.getBoundingClientRect()
        setTargetRect(rect)
      }, 300)
      return () => clearTimeout(timer)
    } else {
      setTargetRect(null)
    }
  }, [isVisible, currentStep, shadowRoot])

  const handleNext = useCallback(() => {
    if (currentStep < TOUR_STEPS.length - 1) {
      setCurrentStep((s) => s + 1)
    } else {
      handleDismiss()
    }
  }, [currentStep])

  const handlePrev = useCallback(() => {
    setCurrentStep((s) => Math.max(0, s - 1))
  }, [])

  const handleDismiss = useCallback(() => {
    setIsVisible(false)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, 'true')
    }
  }, [])

  if (!isVisible) return null

  const step = TOUR_STEPS[currentStep]
  if (!step) return null

  // Calculate tooltip position relative to the target
  const tooltipStyle: React.CSSProperties = { position: 'fixed', zIndex: 10001 }
  if (targetRect) {
    const gap = 12
    switch (step.position) {
      case 'bottom':
        tooltipStyle.top = targetRect.bottom + gap
        tooltipStyle.left = Math.max(16, Math.min(
          targetRect.left + targetRect.width / 2 - 160,
          (typeof window !== 'undefined' ? window.innerWidth : 800) - 336,
        ))
        break
      case 'top':
        tooltipStyle.bottom = (typeof window !== 'undefined' ? window.innerHeight : 800) - targetRect.top + gap
        tooltipStyle.left = Math.max(16, Math.min(
          targetRect.left + targetRect.width / 2 - 160,
          (typeof window !== 'undefined' ? window.innerWidth : 800) - 336,
        ))
        break
      case 'right':
        tooltipStyle.top = targetRect.top + targetRect.height / 2 - 60
        tooltipStyle.left = targetRect.right + gap
        break
      case 'left':
        tooltipStyle.top = targetRect.top + targetRect.height / 2 - 60
        tooltipStyle.right = (typeof window !== 'undefined' ? window.innerWidth : 800) - targetRect.left + gap
        break
    }
  } else {
    // Fallback: center of screen
    tooltipStyle.top = '50%'
    tooltipStyle.left = '50%'
    tooltipStyle.transform = 'translate(-50%, -50%)'
  }

  return (
    <>
      {/* Backdrop overlay */}
      <div
        className="fixed inset-0 z-[10000] bg-black/40 transition-opacity"
        onClick={handleDismiss}
      />

      {/* Spotlight cutout on target */}
      {targetRect && (
        <div
          className="fixed z-[10000] rounded-lg ring-4 ring-white/80 shadow-2xl pointer-events-none"
          style={{
            top: targetRect.top - 4,
            left: targetRect.left - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.4)',
          }}
        />
      )}

      {/* Tooltip card */}
      <div
        className="w-80 rounded-xl border bg-card p-5 shadow-2xl"
        style={tooltipStyle}
      >
        <div className="mb-1 flex items-start justify-between">
          <h4 className="text-sm font-semibold">{step.title}</h4>
          <button
            onClick={handleDismiss}
            className="ml-2 rounded p-0.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          {step.description}
        </p>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {currentStep + 1} / {TOUR_STEPS.length}
          </span>
          <div className="flex items-center gap-2">
            {currentStep > 0 && (
              <button
                onClick={handlePrev}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted/60"
                style={{ borderColor: 'var(--border)' }}
              >
                <ChevronLeft className="size-3" />
                Back
              </button>
            )}
            <button
              onClick={handleNext}
              className="inline-flex items-center gap-1 rounded-md bg-foreground px-3 py-1 text-xs font-medium text-background transition-colors hover:bg-foreground/90"
            >
              {currentStep === TOUR_STEPS.length - 1 ? 'Done' : 'Next'}
              {currentStep < TOUR_STEPS.length - 1 && (
                <ChevronRight className="size-3" />
              )}
            </button>
          </div>
        </div>

        {/* Step dots */}
        <div className="mt-3 flex justify-center gap-1.5">
          {TOUR_STEPS.map((_, i) => (
            <div
              key={i}
              className={`size-1.5 rounded-full transition-colors ${
                i === currentStep ? 'bg-foreground' : 'bg-muted-foreground/30'
              }`}
            />
          ))}
        </div>
      </div>
    </>
  )
}
