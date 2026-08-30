/**
 * Golden-behavior tests for the structural-mutation engine. These lock in
 * the exact transforms extracted from lib/actions/documents.ts — if a test
 * here starts failing, web AND desktop editing both regress.
 *
 * Run: pnpm --filter @html-docs/editor test
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyStructuralOp,
  findPreviousRegionKey,
  regionContentContainsInvalidBlocks,
  sanitizeHtmlBlockContent,
  stripCommentHighlights,
} from './engine'

const SHELL = [
  '<html><head><title>T</title></head><body>',
  '<h1 data-editable-region="region-aaaa1111">{{region-aaaa1111}}</h1>',
  '<p data-editable-region="region-bbbb2222">{{region-bbbb2222}}</p>',
  '<ul>',
  '<li data-editable-region="region-cccc3333">{{region-cccc3333}}</li>',
  '<li data-editable-region="region-dddd4444">{{region-dddd4444}}</li>',
  '</ul>',
  '<p data-editable-region="region-eeee5555">{{region-eeee5555}}</p>',
  '</body></html>',
].join('\n')

function expectOk(result: ReturnType<typeof applyStructuralOp>) {
  assert.ok(result.ok, `expected ok, got: ${!result.ok ? result.error : ''}`)
  return result
}

test('insertEmpty: inserts a styled <p> after the anchor, honors clientKey', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertEmpty',
      afterRegionKey: 'region-bbbb2222',
      clientKey: 'region-clientkey',
    }),
  )
  assert.equal(r.newRegionKey, 'region-clientkey')
  assert.deepEqual(r.insertRegions, { 'region-clientkey': '' })
  assert.match(
    r.newHtml,
    /<p data-editable-region="region-bbbb2222">\{\{region-bbbb2222\}\}<\/p>\s*<p data-editable-region="region-clientkey" style="margin-top: 1em">\{\{region-clientkey\}\}<\/p>/,
  )
})

test('duplicate: clones tag/attrs, fresh key + placeholder, margin-top, carries source content', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'duplicate',
      regionKey: 'region-aaaa1111',
      sourceContent: '<b>Title</b>',
    }),
  )
  const key = r.newRegionKey!
  assert.notEqual(key, 'region-aaaa1111')
  assert.equal(r.newRegionContent, '<b>Title</b>')
  assert.deepEqual(r.insertRegions, { [key]: '<b>Title</b>' })
  assert.ok(
    r.newHtml.includes(`<h1 data-editable-region="${key}" style="margin-top: 1em">{{${key}}}</h1>`),
    'clone is an h1 with margin-top and fresh placeholder',
  )
})

test('replaceWithBlocks: turns one placeholder into independently editable sibling regions', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'replaceWithBlocks',
      regionKey: 'region-bbbb2222',
      blocks: [
        { tag: 'h1', html: 'HTML Docs' },
        {
          tag: 'p',
          html: 'Humans and <strong>AI agents</strong> collaborate here.',
        },
        {
          tag: 'ul',
          html: '<li>Drafting</li><li>Review</li>',
        },
      ],
    }),
  )
  const insertedKeys = Object.keys(r.insertRegions)
  assert.equal(insertedKeys.length, 2)
  assert.equal(r.updateRegions['region-bbbb2222'], 'HTML Docs')
  assert.equal(
    r.insertRegions[insertedKeys[0]],
    'Humans and <strong>AI agents</strong> collaborate here.',
  )
  assert.equal(
    r.insertRegions[insertedKeys[1]],
    '<li>Drafting</li><li>Review</li>',
  )
  assert.match(
    r.newHtml,
    new RegExp(
      '<h1 data-editable-region="region-bbbb2222">\\{\\{region-bbbb2222\\}\\}</h1>' +
        `<p data-editable-region="${insertedKeys[0]}">\\{\\{${insertedKeys[0]}\\}\\}</p>` +
        `<ul data-editable-region="${insertedKeys[1]}">\\{\\{${insertedKeys[1]}\\}\\}</ul>`,
    ),
  )
})

test('replaceWithBlocks: tables keep their persisted HTML out of the shell', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'replaceWithBlocks',
      regionKey: 'region-bbbb2222',
      blocks: [
        {
          tag: 'table',
          html: '<tbody><tr><td>Editable</td></tr></tbody>',
        },
      ],
    }),
  )
  assert.match(
    r.newHtml,
    /<table data-editable-region="region-bbbb2222"><\/table>/,
  )
  assert.doesNotMatch(r.newHtml, /\{\{region-bbbb2222\}\}/)
  assert.equal(
    r.updateRegions['region-bbbb2222'],
    '<tbody><tr><td>Editable</td></tr></tbody>',
  )
})

test('region rewrite guard rejects block wrappers inside text-like regions', () => {
  assert.equal(
    regionContentContainsInvalidBlocks(
      SHELL,
      'region-bbbb2222',
      '<h1>Title</h1><p>Draft</p>',
    ),
    true,
  )
  assert.equal(
    regionContentContainsInvalidBlocks(
      SHELL,
      'region-bbbb2222',
      'Clear <strong>summary</strong>',
    ),
    false,
  )
  assert.equal(
    regionContentContainsInvalidBlocks(
      '<div data-editable-region="region-layout">{{region-layout}}</div>',
      'region-layout',
      '<div class="card"><p>Nested layout</p></div>',
    ),
    false,
  )
})

test('split: paragraph → same tag; head goes to update, tail to insert', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'split',
      regionKey: 'region-bbbb2222',
      headHtml: 'before',
      tailHtml: 'after',
    }),
  )
  assert.deepEqual(r.updateRegions, { 'region-bbbb2222': 'before' })
  assert.equal(r.newRegionContent, 'after')
  const key = r.newRegionKey!
  assert.ok(r.newHtml.includes(`<p data-editable-region="${key}">{{${key}}}</p>`))
})

test('split: heading after visible content creates a <p> tail', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'split',
      regionKey: 'region-aaaa1111',
      headHtml: 'h',
      tailHtml: 't',
    }),
  )
  const key = r.newRegionKey!
  assert.ok(r.newHtml.includes(`<p data-editable-region="${key}">`), 'heading splits into <p>')
})

test('split: list item → another <li>, honors client-supplied newKey', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'split',
      regionKey: 'region-cccc3333',
      headHtml: 'h',
      tailHtml: 't',
      newKey: 'region-optimist',
    }),
  )
  assert.equal(r.newRegionKey, 'region-optimist')
  assert.match(
    r.newHtml,
    /<li data-editable-region="region-cccc3333">\{\{region-cccc3333\}\}<\/li>\s*<li data-editable-region="region-optimist">\{\{region-optimist\}\}<\/li>/,
  )
})

test('split: todo div → fresh todo with checkbox initialContent + span-wrapped tail', () => {
  const todoShell =
    '<body><div data-editable-region="region-todo1111" class="todo">{{region-todo1111}}</div></body>'
  const r = expectOk(
    applyStructuralOp(todoShell, {
      kind: 'split',
      regionKey: 'region-todo1111',
      headHtml: 'done part',
      tailHtml: '<span>rest</span>',
    }),
  )
  const key = r.newRegionKey!
  assert.ok(r.newHtml.includes(`<div data-editable-region="${key}" class="todo">`))
  // tail = todo initialContent + user text in its own span, deduped
  assert.ok(r.newRegionContent!.includes('<span>rest</span>'))
  assert.ok(r.newRegionContent!.includes('checkbox') || r.newRegionContent!.includes('input'),
    `tail carries todo initial content: ${r.newRegionContent}`)
})

test('insertBlockAfter: li anchor coalesces into the existing list', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-cccc3333',
      blockTypeId: 'bullet',
    }),
  )
  const key = r.newRegionKey!
  assert.match(
    r.newHtml,
    new RegExp(
      `<li data-editable-region="region-cccc3333">\\{\\{region-cccc3333\\}\\}</li>\\s*<li data-editable-region="${key}">`,
    ),
    'new li sits inside the same list, unwrapped',
  )
})

test('insertBlockAfter: divider is insertOnly → trailing <p> becomes focus, hr is mediaRegion', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-eeee5555',
      blockTypeId: 'divider',
    }),
  )
  assert.ok(r.mediaRegionKey, 'divider exposes mediaRegionKey')
  assert.notEqual(r.newRegionKey, r.mediaRegionKey)
  assert.ok(r.newHtml.includes(`<hr data-editable-region="${r.mediaRegionKey}"`))
  assert.ok(r.newHtml.includes(`<p data-editable-region="${r.newRegionKey}">`))
  assert.equal(r.insertRegions[r.newRegionKey!], '')
})

test('insertBlockAfter: video is an atomic insertOnly media block', () => {
  const r = applyStructuralOp('<p data-editable-region="region-a">{{region-a}}</p>', {
    kind: 'insertBlockAfter',
    afterRegionKey: 'region-a',
    blockTypeId: 'video',
    mediaUrl: 'https://cdn.example.test/render.mp4',
  })
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.ok(r.mediaRegionKey)
  assert.match(r.insertRegions[r.mediaRegionKey!], /<video/)
  assert.match(r.insertRegions[r.mediaRegionKey!], /contenteditable="false"/)
  assert.match(r.insertRegions[r.mediaRegionKey!], /render\.mp4/)
  assert.notEqual(r.newRegionKey, r.mediaRegionKey)
})

test('insertBlockAfter: image can persist original-quality markup and alt text', () => {
  const r = expectOk(
    applyStructuralOp('<p data-editable-region="region-a">{{region-a}}</p>', {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-a',
      blockTypeId: 'image',
      mediaUrl: 'https://cdn.example.test/original.png',
      blockContent:
        '<img src="https://cdn.example.test/original.png" alt="Architecture" style="max-width:100%;width:auto;height:auto" />' +
        '<figcaption>Original diagram</figcaption>',
    }),
  )
  assert.ok(r.mediaRegionKey)
  assert.match(r.insertRegions[r.mediaRegionKey!], /alt="Architecture"/)
  assert.match(r.insertRegions[r.mediaRegionKey!], /width:auto/)
  assert.match(r.insertRegions[r.mediaRegionKey!], /<figcaption>Original diagram<\/figcaption>/)
})

test('insertBlockAfter: table keeps its placeholder out of invalid table markup', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-eeee5555',
      blockTypeId: 'table',
    }),
  )
  assert.ok(r.mediaRegionKey)
  assert.match(
    r.newHtml,
    new RegExp(
      `<table data-editable-region="${r.mediaRegionKey}"></table>`,
    ),
  )
  assert.ok(
    !r.newHtml.includes(`{{${r.mediaRegionKey}}}`),
    'table region content is restored through its data attribute, not an invalid text placeholder',
  )
  assert.match(r.insertRegions[r.mediaRegionKey!], /<thead>/)
  assert.match(r.insertRegions[r.mediaRegionKey!], /<tbody>/)
})

test('commitSlashInsertAfter: strips comment highlights and updates the anchor row', () => {
  const dirty = 'hello <mark class="comment-highlight" data-x="1">world</mark>'
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'commitSlashInsertAfter',
      regionKey: 'region-bbbb2222',
      currentContent: dirty,
      blockTypeId: 'h2',
    }),
  )
  assert.equal(r.updateRegions['region-bbbb2222'], 'hello world')
  assert.ok(r.newRegionKey)
})

test('insertBlockAfter: HTML / SVG is atomic, sanitized, and followed by a focus paragraph', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-bbbb2222',
      blockTypeId: 'html',
      blockContent:
        '<svg viewBox="0 0 40 20" onclick="bad()">' +
        '<script>alert(1)</script><path d="M0 10 H40" stroke="currentColor" />' +
        '</svg>',
    }),
  )
  assert.ok(r.mediaRegionKey)
  assert.notEqual(r.newRegionKey, r.mediaRegionKey)
  assert.ok(
    r.newHtml.includes(
      `<div data-editable-region="${r.mediaRegionKey}" data-html-block="true">`,
    ),
  )
  assert.ok(r.newHtml.includes(`<p data-editable-region="${r.newRegionKey}">`))
  assert.match(r.mediaRegionContent ?? '', /<svg[^>]*viewBox="0 0 40 20"/)
  assert.doesNotMatch(r.mediaRegionContent ?? '', /script|onclick/i)
  assert.equal(r.insertRegions[r.mediaRegionKey!], r.mediaRegionContent)
})

test('insertBlockAfter: API callers can populate a text-like block atomically', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'insertBlockAfter',
      afterRegionKey: 'region-bbbb2222',
      blockTypeId: 'callout',
      blockContent:
        '<mark class="comment-highlight" data-comment-id="stale">Agent note</mark>',
    }),
  )
  assert.ok(r.newRegionKey)
  assert.equal(r.insertRegions[r.newRegionKey!], 'Agent note')
  assert.match(r.newHtml, /<aside[^>]*class="callout"/)
})

test('convertType: HTML / SVG preserves sanitized content on the converted region', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'convertType',
      regionKey: 'region-bbbb2222',
      blockTypeId: 'html',
      sourceContent: '',
      blockContent:
        '<div data-editable-region="region-evil" onmouseover="bad()"><strong>Safe</strong></div>',
    }),
  )
  assert.ok(r.newHtml.includes('data-html-block="true"'))
  assert.equal(r.mediaRegionKey, 'region-bbbb2222')
  assert.equal(r.mediaRegionContent, '<div><strong>Safe</strong></div>')
  assert.equal(r.updateRegions['region-bbbb2222'], '<div><strong>Safe</strong></div>')
})

test('updateHtmlBlock: only updates marked HTML regions and rejects nested editor attributes', () => {
  const htmlShell =
    '<body><div data-editable-region="region-html111" data-html-block="true">{{region-html111}}</div></body>'
  const r = expectOk(
    applyStructuralOp(htmlShell, {
      kind: 'updateHtmlBlock',
      regionKey: 'region-html111',
      blockContent:
        '<svg contenteditable="true"><a href="javascript:alert(1)">Link</a></svg>',
    }),
  )
  assert.equal(r.shellChanged, false)
  assert.equal(
    r.updateRegions['region-html111'],
    '<svg><a>Link</a></svg>',
  )

  const rejected = applyStructuralOp(SHELL, {
    kind: 'updateHtmlBlock',
    regionKey: 'region-bbbb2222',
    blockContent: '<div>nope</div>',
  })
  assert.ok(!rejected.ok && /not an HTML block/.test(rejected.error))
})

test('convertType: an atomic HTML block cannot be converted into a text wrapper', () => {
  const htmlShell =
    '<body><div data-editable-region="region-html111" data-html-block="true">{{region-html111}}</div></body>'
  const r = applyStructuralOp(htmlShell, {
    kind: 'convertType',
    regionKey: 'region-html111',
    blockTypeId: 'text',
    sourceContent: '<svg viewBox="0 0 20 20"></svg>',
  })
  assert.ok(!r.ok && /HTML source editor/.test(r.error))
})

test('sanitizeHtmlBlockContent keeps inline styles and SVG defs but rejects executable-only input', () => {
  const safe = sanitizeHtmlBlockContent(
    '<style>.node{fill:#f97316}</style>' +
    '<svg viewBox="0 0 20 20"><defs><linearGradient id="g"></linearGradient></defs>' +
    '<circle class="node" style="stroke:#7c2d12" cx="10" cy="10" r="8"/></svg>',
  )
  assert.match(safe, /<style>/)
  assert.match(safe, /linearGradient/)
  assert.match(safe, /style="stroke:#7c2d12"/)
  assert.throws(
    () => sanitizeHtmlBlockContent('<script>alert(1)</script>'),
    /no supported content/,
  )
})

test('convertType: li → paragraph lifts out of the list and splits trailing items', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'convertType',
      regionKey: 'region-cccc3333',
      blockTypeId: 'text',
      sourceContent: 'item text',
    }),
  )
  // The converted paragraph sits after the list; region-dddd4444 stays in a list.
  assert.ok(r.newHtml.includes('<p data-editable-region="region-cccc3333">'))
  assert.match(r.newHtml, /<ul>\s*<li data-editable-region="region-dddd4444">/)
  // li was first item → original list emptied and removed: exactly one <ul> remains
  assert.equal(r.newHtml.split('<ul>').length - 1, 1)
})

test('convertType: paragraph → bullet wraps in a fresh <ul>', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'convertType',
      regionKey: 'region-bbbb2222',
      blockTypeId: 'bullet',
      sourceContent: 'text',
    }),
  )
  assert.match(r.newHtml, /<ul>\s*<li data-editable-region="region-bbbb2222">/)
})

test('convertType: empty paragraph → todo writes initialContent to the row', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'convertType',
      regionKey: 'region-bbbb2222',
      blockTypeId: 'todo',
      sourceContent: '',
    }),
  )
  assert.ok(r.updateRegions['region-bbbb2222'], 'empty region gets todo initialContent')
})

test('convertType: non-empty paragraph keeps its content (no row update)', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'convertType',
      regionKey: 'region-bbbb2222',
      blockTypeId: 'h1',
      sourceContent: 'keep me',
    }),
  )
  assert.deepEqual(r.updateRegions, {})
  assert.equal(r.newRegionContent, 'keep me')
})

test('move: swaps with previous editable region', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, { kind: 'move', regionKey: 'region-bbbb2222', direction: 'up' }),
  )
  const posB = r.newHtml.indexOf('region-bbbb2222')
  const posA = r.newHtml.indexOf('region-aaaa1111')
  assert.ok(posB < posA, 'b moved above a')
})

test('move: top block up is an error', () => {
  const r = applyStructuralOp(SHELL, {
    kind: 'move',
    regionKey: 'region-aaaa1111',
    direction: 'up',
  })
  assert.ok(!r.ok && /Already at the top/.test(r.error))
})

test('moveToSibling: rejects cross-parent moves', () => {
  const r = applyStructuralOp(SHELL, {
    kind: 'moveToSibling',
    regionKey: 'region-cccc3333', // inside <ul>
    targetRegionKey: 'region-bbbb2222', // body-level
    position: 'after',
  })
  assert.ok(!r.ok && /same section/.test(r.error))
})

test('mergePrevious: folds content into prev, deletes row, caret at join', () => {
  const prevKey = findPreviousRegionKey(SHELL, 'region-bbbb2222')
  assert.equal(prevKey, 'region-aaaa1111')
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'mergePrevious',
      regionKey: 'region-bbbb2222',
      prevKey: prevKey!,
      prevContent: 'Hello ',
      myContent: 'world',
    }),
  )
  assert.deepEqual(r.updateRegions, { 'region-aaaa1111': 'Hello world' })
  assert.deepEqual(r.deleteRegionKeys, ['region-bbbb2222'])
  assert.equal(r.caretOffset, 'Hello '.length)
  assert.equal(r.mergedIntoKey, 'region-aaaa1111')
  assert.ok(!r.newHtml.includes('region-bbbb2222'))
})

test('mergePrevious: stale prevKey is rejected', () => {
  const r = applyStructuralOp(SHELL, {
    kind: 'mergePrevious',
    regionKey: 'region-bbbb2222',
    prevKey: 'region-wrong000',
    prevContent: '',
    myContent: '',
  })
  assert.ok(!r.ok)
})

test('mergePrevious: caret offset counts visible text, not HTML markup', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'mergePrevious',
      regionKey: 'region-bbbb2222',
      prevKey: 'region-aaaa1111',
      prevContent: '<strong>Hello</strong> ',
      myContent: 'world',
    }),
  )
  assert.equal(r.caretOffset, 'Hello '.length)
})

test('mergePrevious: crosses a list boundary and removes an empty list', () => {
  const html =
    '<html><body><p data-editable-region="region-bbbb2222">{{region-bbbb2222}}</p><ul><li data-editable-region="region-cccc3333">{{region-cccc3333}}</li></ul></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'mergePrevious',
      regionKey: 'region-cccc3333',
      prevKey: 'region-bbbb2222',
      prevContent: 'above',
      myContent: 'list item',
    }),
  )
  assert.doesNotMatch(r.newHtml, /<ul>/)
  assert.deepEqual(r.updateRegions, {
    'region-bbbb2222': 'abovelist item',
  })
})

test('indent: li indents up to the cap, then no-ops; out removes the attr at 0', () => {
  let html = SHELL
  for (let i = 1; i <= 3; i++) {
    const r = expectOk(applyStructuralOp(html, { kind: 'indent', regionKey: 'region-cccc3333', direction: 'in' }))
    assert.equal(r.shellChanged, true)
    assert.ok(r.newHtml.includes(`data-indent="${i}"`))
    html = r.newHtml
  }
  const capped = expectOk(applyStructuralOp(html, { kind: 'indent', regionKey: 'region-cccc3333', direction: 'in' }))
  assert.equal(capped.shellChanged, false)

  const out = expectOk(applyStructuralOp(html, { kind: 'indent', regionKey: 'region-cccc3333', direction: 'out' }))
  assert.ok(out.newHtml.includes('data-indent="2"'))
})

test('setIndentLevel: persists the final absolute level in one mutation', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'setIndentLevel',
      regionKey: 'region-cccc3333',
      level: 3,
    }),
  )
  assert.match(r.newHtml, /data-indent="3"/)
  const reset = expectOk(
    applyStructuralOp(r.newHtml, {
      kind: 'setIndentLevel',
      regionKey: 'region-cccc3333',
      level: 0,
    }),
  )
  assert.doesNotMatch(reset.newHtml, /data-indent=/)
})

test('split: indented list items inherit their indent level', () => {
  const html =
    '<html><body><ul><li data-editable-region="region-cccc3333" data-indent="2">{{region-cccc3333}}</li></ul></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'split',
      regionKey: 'region-cccc3333',
      headHtml: 'parent',
      tailHtml: 'child',
      newKey: 'region-dddd4444',
    }),
  )
  assert.match(
    r.newHtml,
    /data-editable-region="region-dddd4444" data-indent="2"/,
  )
})

test('split: live indent overrides a stale shell during an immediate Enter', () => {
  const html =
    '<html><body><ul><li data-editable-region="region-cccc3333">{{region-cccc3333}}</li></ul></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'split',
      regionKey: 'region-cccc3333',
      headHtml: 'parent',
      tailHtml: 'child',
      newKey: 'region-dddd4444',
      indentLevel: 2,
    }),
  )
  assert.match(
    r.newHtml,
    /data-editable-region="region-cccc3333" data-indent="2"/,
  )
  assert.match(
    r.newHtml,
    /data-editable-region="region-dddd4444" data-indent="2"/,
  )
})

test('split: indented todo items inherit their indent level', () => {
  const html =
    '<html><body><div class="todo" data-editable-region="region-cccc3333" data-indent="3">{{region-cccc3333}}</div></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'split',
      regionKey: 'region-cccc3333',
      headHtml: '<input type="checkbox"><span>parent</span>',
      tailHtml: 'child',
      newKey: 'region-dddd4444',
    }),
  )
  assert.match(
    r.newHtml,
    /data-editable-region="region-dddd4444" class="todo" data-indent="3"/,
  )
})

test('split: heading at offset zero keeps the moved text and source styling as a heading', () => {
  const html =
    '<html><body><h2 data-editable-region="region-heading" class="section-title" style="color: red">{{region-heading}}</h2></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'split',
      regionKey: 'region-heading',
      headHtml: '',
      tailHtml: '<strong>Hash Maps</strong>',
      newKey: 'region-tail',
    }),
  )

  assert.match(
    r.newHtml,
    /<p data-editable-region="region-heading">\{\{region-heading\}\}<\/p>/,
  )
  assert.match(
    r.newHtml,
    /<h2 data-editable-region="region-tail" class="section-title" style="color: red">\{\{region-tail\}\}<\/h2>/,
  )
  assert.deepEqual(r.updateRegions, { 'region-heading': '' })
  assert.deepEqual(r.insertRegions, {
    'region-tail': '<strong>Hash Maps</strong>',
  })
})

test('split: heading after visible content still creates a paragraph tail', () => {
  const html =
    '<html><body><h2 data-editable-region="region-heading">{{region-heading}}</h2></body></html>'
  const r = expectOk(
    applyStructuralOp(html, {
      kind: 'split',
      regionKey: 'region-heading',
      headHtml: 'Hash',
      tailHtml: ' Maps',
      newKey: 'region-tail',
    }),
  )

  assert.match(
    r.newHtml,
    /<h2 data-editable-region="region-heading">\{\{region-heading\}\}<\/h2><p data-editable-region="region-tail">\{\{region-tail\}\}<\/p>/,
  )
})

test('indent: non-indentable tag no-ops with ok', () => {
  const r = expectOk(applyStructuralOp(SHELL, { kind: 'indent', regionKey: 'region-bbbb2222', direction: 'in' }))
  assert.equal(r.shellChanged, false)
  assert.equal(r.newHtml, SHELL)
})

test('delete: removes element + queues row delete', () => {
  const r = expectOk(applyStructuralOp(SHELL, { kind: 'delete', regionKey: 'region-bbbb2222' }))
  assert.equal(r.shellChanged, true)
  assert.ok(!r.newHtml.includes('region-bbbb2222'))
  assert.deepEqual(r.deleteRegionKeys, ['region-bbbb2222'])
})

test('delete: removes the empty list wrapper after deleting its last item', () => {
  const r = expectOk(
    applyStructuralOp(
      '<body><p data-editable-region="region-head">{{region-head}}</p><ul><li data-editable-region="region-list">{{region-list}}</li></ul></body>',
      { kind: 'delete', regionKey: 'region-list' },
    ),
  )

  assert.doesNotMatch(r.newHtml, /region-list|<ul>/)
  assert.match(r.newHtml, /region-head/)
  assert.deepEqual(r.deleteRegionKeys, ['region-list'])
})

test('delete: removes a foster-parented legacy table placeholder', () => {
  const r = expectOk(
    applyStructuralOp(
      '<body>{{region-table1}}<table data-editable-region="region-table1"></table></body>',
      { kind: 'delete', regionKey: 'region-table1' },
    ),
  )
  assert.doesNotMatch(r.newHtml, /region-table1/)
  assert.deepEqual(r.deleteRegionKeys, ['region-table1'])
})

test('delete: key missing from shell still deletes the row (shell drift)', () => {
  const r = expectOk(applyStructuralOp(SHELL, { kind: 'delete', regionKey: 'region-gone9999' }))
  assert.equal(r.shellChanged, false)
  assert.equal(r.newHtml, SHELL)
  assert.deepEqual(r.deleteRegionKeys, ['region-gone9999'])
})

test('deleteMany: removes blocks, empty list wrappers, and updates truncated rows atomically', () => {
  const r = expectOk(
    applyStructuralOp(
      '<body><ul><li data-editable-region="region-list">{{region-list}}</li></ul><p data-editable-region="region-tail">{{region-tail}}</p></body>',
      {
        kind: 'deleteMany',
        regionKeys: ['region-list'],
        truncateRegions: [
          {
            regionKey: 'region-tail',
            newContent:
              'kept <mark class="line-highlight" data-highlight-id="h1">text</mark>',
          },
        ],
      },
    ),
  )

  assert.doesNotMatch(r.newHtml, /region-list|<ul>/)
  assert.deepEqual(r.deleteRegionKeys, ['region-list'])
  assert.deepEqual(r.updateRegions, { 'region-tail': 'kept text' })
})

test('deleteMany: missing shell keys are still deleted from region storage', () => {
  const r = expectOk(
    applyStructuralOp(SHELL, {
      kind: 'deleteMany',
      regionKeys: ['region-missing-a', 'region-missing-b'],
      truncateRegions: [],
    }),
  )

  assert.equal(r.shellChanged, false)
  assert.equal(r.newHtml, SHELL)
  assert.deepEqual(r.deleteRegionKeys, [
    'region-missing-a',
    'region-missing-b',
  ])
})

test('upgradeToDivWrapper: p → div keeps attrs/content; non-p no-ops', () => {
  const r = expectOk(applyStructuralOp(SHELL, { kind: 'upgradeToDivWrapper', regionKey: 'region-bbbb2222' }))
  assert.ok(r.newHtml.includes('<div data-editable-region="region-bbbb2222">{{region-bbbb2222}}</div>'))

  const noop = expectOk(applyStructuralOp(SHELL, { kind: 'upgradeToDivWrapper', regionKey: 'region-aaaa1111' }))
  assert.equal(noop.shellChanged, false)
})

test('stripCommentHighlights leaves nested non-comment marks alone', () => {
  const html =
    'a <mark class="other">keep</mark> b <mark class="x comment-highlight y">strip</mark> c <mark class="line-highlight">standalone</mark>'
  assert.equal(
    stripCommentHighlights(html),
    'a <mark class="other">keep</mark> b strip c standalone',
  )
})

test('parser round-trip: reconstruct → reparse preserves region keys and content', async () => {
  const { parseHtml, reconstructHtml } = await import('../parser/html-parser')
  const first = parseHtml(
    '<html><head><title>T</title></head><body><h1>Hello</h1><p>World <b>bold</b></p><hr></body></html>',
  )
  const keys = Object.keys(first.regions)
  assert.ok(keys.length >= 2)

  const full = reconstructHtml(first.shellHtml, first.regions)
  const second = parseHtml(full, { recollectExistingRegions: true })
  assert.deepEqual(
    Object.fromEntries(keys.map((k) => [k, second.regions[k]])),
    first.regions,
    'every original key survives with identical content',
  )
  // And the shell is placeholder-form again
  for (const k of keys) assert.ok(second.shellHtml.includes(`{{${k}}}`))
  // Idempotent: round-trip a second time
  const third = parseHtml(reconstructHtml(second.shellHtml, second.regions), {
    recollectExistingRegions: true,
  })
  assert.deepEqual(third.regions, second.regions)
})
