/**
 * Gesture-safe navigation to a freshly created/imported document.
 *
 * All import/create flows finish with an async server action, so by the
 * time we navigate the browser no longer considers the call part of a
 * trusted user gesture. Mobile browsers block window.open() outright in
 * that state, and the 'noopener' feature makes window.open return null
 * even on success — so a naive "check the return value" fallback either
 * dead-ends (no fallback) or double-navigates (fallback fires alongside
 * a successful popup).
 */

interface DocRouter {
  push: (href: string) => void
}

function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

/**
 * Navigate to `url` after an async gap. When `newTab` is set, desktop
 * browsers get a new tab (with a same-tab fallback if the popup is
 * blocked); touch devices always navigate in the same tab, since the
 * popup would be blocked anyway and new tabs are poor UX on phones.
 *
 * Returns which navigation actually happened so callers can decide
 * whether the current page sticks around (e.g. hide a loading overlay
 * only when a new tab opened).
 */
export function openDocumentAfterAsync(
  router: DocRouter,
  url: string,
  newTab?: boolean,
): 'same-tab' | 'new-tab' {
  if (!newTab || isTouchDevice()) {
    router.push(url)
    return 'same-tab'
  }
  // Omit 'noopener' from the feature string so the return value reliably
  // distinguishes "opened" from "popup blocked"; sever the opener by hand.
  const win = window.open(url, '_blank')
  if (win) {
    win.opener = null
    return 'new-tab'
  }
  router.push(url)
  return 'same-tab'
}
