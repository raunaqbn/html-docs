/**
 * Block-type registry. Single source of truth for:
 *   • Slash command menu (components/blocks/slash-command-menu.tsx)
 *   • Block menu's "Turn into" submenu (components/blocks/block-menu.tsx)
 *   • Server-side convertRegionType (lib/actions/documents.ts)
 *
 * Each block type maps to ONE editable HTML element. The region key is
 * preserved across type conversions; only the tag (and optionally
 * wrapping element + attrs) changes. This keeps the existing region
 * model (one region = one block) intact.
 *
 * Notion-comparable scope per the plan:
 *   text, h1, h2, h3, bullet, numbered, quote, divider, callout, todo,
 *   code, image, embed, table, raw HTML / SVG.
 *
 * `tag` is what the editable element becomes. `wrap` is an optional
 * parent that the server action wraps around it (e.g. <ul> for bullet
 * items). `keywords` powers slash-command fuzzy matching.
 */

export type BlockTypeId =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'numbered'
  | 'quote'
  | 'divider'
  | 'callout'
  | 'todo'
  | 'code'
  | 'image'
  | 'video'
  | 'embed'
  | 'table'
  | 'html'

export interface BlockType {
  id: BlockTypeId
  label: string
  description: string
  // Single emoji works fine here — the slash menu uses it as the icon.
  // Avoids pulling in another lucide import per type.
  icon: string
  // Keystroke hint shown in the menu (purely informational; we only
  // wire the slash-menu trigger in v1, not these direct shortcuts).
  shortcut?: string
  // Tag the editable element becomes after conversion.
  tag: 'p' | 'h1' | 'h2' | 'h3' | 'li' | 'blockquote' | 'hr' | 'aside' | 'div' | 'pre' | 'figure' | 'iframe' | 'table'
  // For list items: the wrapping <ul>/<ol> the server action coalesces
  // adjacent siblings into. Anything else: undefined.
  wrap?: 'ul' | 'ol'
  // Additional class added to the converted element (callout, todo, etc.).
  className?: string
  // Initial inner-HTML content placed in newly-converted regions when the
  // region was previously empty. Used for: divider (always self-closed),
  // todo (the checkbox input), code (an empty <code class="language-…">).
  initialContent?: string
  // Search keywords for fuzzy filtering.
  keywords: string[]
  // True for blocks that don't accept text as their primary content
  // (divider, image, embed). Used by the slash-menu to skip the
  // "split current region" optimization and just insert below.
  insertOnly?: boolean
  // True for block types that should NOT appear in the "Turn into"
  // picker — they only make sense as fresh inserts (slash menu / + button),
  // not as conversions of an existing region. Tables are the canonical
  // example: converting a single paragraph into a multi-cell table
  // doesn't have a sensible mapping.
  noConvert?: boolean
}

export const BLOCK_TYPES: BlockType[] = [
  {
    id: 'text',
    label: 'Text',
    description: 'Just start writing with plain text.',
    icon: '📝',
    tag: 'p',
    keywords: ['text', 'paragraph', 'plain', 'p'],
  },
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Big section heading.',
    icon: 'H₁',
    shortcut: '#',
    tag: 'h1',
    keywords: ['h1', 'heading', 'title', 'large'],
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Medium section heading.',
    icon: 'H₂',
    shortcut: '##',
    tag: 'h2',
    keywords: ['h2', 'heading', 'subtitle'],
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Small section heading.',
    icon: 'H₃',
    shortcut: '###',
    tag: 'h3',
    keywords: ['h3', 'heading'],
  },
  {
    id: 'bullet',
    label: 'Bulleted list',
    description: 'A simple bulleted list.',
    icon: '•',
    shortcut: '-',
    tag: 'li',
    wrap: 'ul',
    keywords: ['bullet', 'list', 'ul', 'unordered'],
  },
  {
    id: 'numbered',
    label: 'Numbered list',
    description: 'A list with numbering.',
    icon: '1.',
    shortcut: '1.',
    tag: 'li',
    wrap: 'ol',
    keywords: ['numbered', 'list', 'ol', 'ordered'],
  },
  {
    id: 'quote',
    label: 'Quote',
    description: 'Capture a quote.',
    icon: '❝',
    shortcut: '>',
    tag: 'blockquote',
    keywords: ['quote', 'blockquote', 'citation'],
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Visual separator between blocks.',
    icon: '—',
    shortcut: '---',
    tag: 'hr',
    keywords: ['divider', 'hr', 'separator', 'rule', 'line'],
    insertOnly: true,
  },
  {
    id: 'callout',
    label: 'Callout',
    description: 'Make a tip, note, or warning stand out.',
    icon: '💡',
    tag: 'aside',
    className: 'callout',
    keywords: ['callout', 'note', 'tip', 'warning', 'aside'],
  },
  {
    id: 'todo',
    label: 'To-do list',
    description: 'Track tasks with a checkbox.',
    icon: '☑',
    shortcut: '[]',
    tag: 'div',
    className: 'todo',
    // Checkbox is contenteditable=false so the user can't backspace it
    // out of existence (issue 7c). The trailing <span> is the actual
    // editable surface — block-keymap focuses it directly so the cursor
    // lands AFTER the checkbox, not before it (issue 7a).
    initialContent: '<input type="checkbox" contenteditable="false" /><span></span>',
    keywords: ['todo', 'task', 'checkbox', 'check'],
  },
  {
    id: 'code',
    label: 'Code',
    description: 'Code snippet with syntax highlighting.',
    icon: '</>',
    shortcut: '```',
    tag: 'pre',
    initialContent: '<code class="language-plaintext"></code>',
    keywords: ['code', 'snippet', 'pre', 'block'],
  },
  {
    id: 'image',
    label: 'Image',
    description: 'Embed an image by URL.',
    icon: '🖼',
    tag: 'figure',
    keywords: ['image', 'img', 'picture', 'photo'],
    insertOnly: true,
  },
  {
    id: 'video',
    label: 'Video',
    description: 'Embed a generated or uploaded video.',
    icon: '▶',
    tag: 'figure',
    keywords: ['video', 'movie', 'mp4', 'webm', 'motion', 'animation'],
    insertOnly: true,
  },
  {
    id: 'embed',
    label: 'Embed',
    description: 'Embed a webpage or video by URL.',
    icon: '🌐',
    tag: 'iframe',
    keywords: ['embed', 'iframe', 'video', 'youtube'],
    insertOnly: true,
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Add a simple table.',
    icon: '▦',
    tag: 'table',
    keywords: ['table', 'grid', 'spreadsheet', 'rows', 'columns'],
    insertOnly: true,
    noConvert: true,
    initialContent:
      '<thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead>' +
      '<tbody><tr><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td></tr></tbody>',
  },
  {
    id: 'html',
    label: 'HTML / SVG',
    description: 'Add a custom visual or layout from HTML.',
    icon: '<>',
    tag: 'div',
    keywords: ['html', 'svg', 'custom', 'markup', 'visual', 'diagram', 'embed', 'code'],
    insertOnly: true,
    noConvert: true,
  },
]

export function getBlockType(id: BlockTypeId): BlockType | undefined {
  return BLOCK_TYPES.find((b) => b.id === id)
}

/**
 * Ranked filter for the slash menu. Splits query on whitespace and
 * scores each token against label + keywords. Empty query returns the
 * original order (which is the canonical Notion-style ordering above).
 */
export function filterBlockTypes(query: string): BlockType[] {
  const q = query.trim().toLowerCase()
  if (!q) return BLOCK_TYPES
  const tokens = q.split(/\s+/)
  const scored = BLOCK_TYPES.map((bt) => {
    const haystack = [bt.label.toLowerCase(), ...bt.keywords].join(' ')
    let score = 0
    for (const t of tokens) {
      if (bt.label.toLowerCase().startsWith(t)) score += 10
      else if (haystack.startsWith(t)) score += 6
      else if (haystack.includes(t)) score += 3
      else return null // every token must match somewhere
    }
    return { bt, score }
  })
  return scored
    .filter((x): x is { bt: BlockType; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.bt)
}
