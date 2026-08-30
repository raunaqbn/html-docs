/**
 * Reflect a live checkbox change into serializable region HTML.
 *
 * The browser toggles HTMLInputElement.checked as a DOM property without
 * updating the checked attribute. Region persistence stores innerHTML, so the
 * property must be mirrored to the attribute before the region is saved.
 *
 * Returns null when the event did not come from a checkbox owned by this
 * region. The ownership check prevents nested legacy regions from saving the
 * same change twice as the change event bubbles.
 */
export function serializeCheckboxChange(
  region: HTMLElement,
  target: EventTarget | null,
): string | null {
  // Avoid instanceof so this also works for elements created in another DOM
  // realm (for example a document preview iframe).
  const checkbox = target as HTMLInputElement | null
  if (checkbox?.tagName !== 'INPUT' || checkbox.type !== 'checkbox') {
    return null
  }
  if (checkbox.closest('[data-editable-region]') !== region) return null

  checkbox.toggleAttribute('checked', checkbox.checked)
  return region.innerHTML
}
