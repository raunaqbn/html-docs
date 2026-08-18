'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { updateRegion } from '@/lib/actions/documents'
import { BLANK_DOC_STYLESHEET } from '@/components/blocks/blank-doc-styles'

/**
 * IframeDocViewer
 *
 * Renders imported HTML inside an opaque-origin sandboxed <iframe srcdoc=...>. The
 * iframe is a real document, so Tailwind CDN, Chart.js, and any other
 * doc-level script run exactly as they would in a standalone tab — same
 * behavior as our present mode. No shadow-DOM-vs-`<base href>` tax, no
 * TreeWalker-vs-shadow-boundary tax, no per-CDN compatibility shims.
 *
 * Editing flow:
 *   - A bootstrap script we inject at the end of <body> makes every
 *     [data-editable-region] element `contenteditable` and forwards click
 *     / input / blur events to the parent via postMessage.
 *   - The parent persists region edits via the existing updateRegion
 *     server action, so storage & liveblocks plumbing don't change.
 *   - Liveblocks remote updates are pushed back into the iframe with
 *     complementary "set region" messages.
 *
 * Omitting allow-same-origin prevents document-authored scripts from reading
 * the application DOM, cookies, or storage. Editing uses postMessage and
 * validates the sending WindowProxy, which works across the opaque boundary.
 */

interface CommentHighlight {
  regionKey: string
  selectedText: string
  commentId: string
  // Zero-based occurrence index of selectedText in the doc at the time
  // the comment was created. Disambiguates between identical strings
  // that appear in multiple places (e.g. "AVGO" repeated across daily
  // trading-plan cards). Optional for back-compat with comments
  // persisted before this column existed.
  anchorOffset?: number
}

interface IframeDocViewerProps {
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
    anchorOffset?: number
  }) => void
  onCommentHighlightClick?: (commentId: string) => void
  /** Fired (debounced) whenever the user's text selection changes
   *  inside the iframe. text === '' means the selection collapsed.
   *  Used by the chat panel to surface a "selected:" chip. */
  onSelectionChange?: (selection: { regionKey: string; text: string } | null) => void
  activeHighlightCommentId?: string | null
  /**
   * True for Notion-style blank docs. Inject the same default prose
   * stylesheet that ShadowDomViewer uses so a doc looks identical
   * across the View-mode toggle (Standard / Block edit). Without this,
   * blank docs render bare browser-default styles in iframe mode while
   * the shadow-DOM mode shows the Notion typography.
   */
  isBlank?: boolean
}

// Message protocol shared by parent and iframe bootstrap.
type IframeMsg =
  | { type: 'editor:ready' }
  | {
      type: 'editor:regionClick'
      regionKey: string
      // Viewport-relative rect of the clicked element so the parent can
      // position any overlay UI (active outline, comment indicators, etc.)
      // in its own coordinate space.
      rect: { top: number; left: number; width: number; height: number }
      selectedText: string
    }
  | {
      type: 'editor:regionInput'
      regionKey: string
      content: string
    }
  | {
      type: 'editor:regionBlur'
      regionKey: string
      content: string
    }
  | {
      type: 'editor:contextMenu'
      regionKey: string
      x: number
      y: number
      selectedText: string
      // Zero-based occurrence index of selectedText within the document
      // at click time. Used to disambiguate when the same text appears
      // multiple times (e.g. "AVGO" repeated across daily cards).
      anchorOffset: number
    }
  | {
      type: 'editor:commentClick'
      commentId: string
    }
  | {
      // Fired (debounced) whenever the user's text selection changes
      // inside the iframe. Used by the chat panel to surface a
      // "selected:" chip and to ground the model's edits in the
      // user's current focus. text === '' means the selection
      // collapsed.
      type: 'editor:selection'
      regionKey: string
      text: string
    }
  | {
      // Broadcast every mousedown inside the iframe so parent UI (context
      // menu, popovers) can dismiss on outside-click. Without this, clicks
      // inside the iframe don't fire the parent document's mousedown
      // listener and any open popover gets stuck open.
      type: 'editor:iframeMousedown'
    }

type ParentMsg =
  | {
      type: 'editor:setRegion'
      regionKey: string
      content: string
    }
  | {
      type: 'editor:setReadOnly'
      readOnly: boolean
    }
  | {
      type: 'editor:setActiveRegion'
      regionKey: string | null
    }
  | {
      type: 'editor:setRegionsWithComments'
      regionKeys: string[]
    }
  | {
      type: 'editor:setCommentHighlights'
      highlights: CommentHighlight[]
    }
  | {
      type: 'editor:scrollToHighlight'
      commentId: string
    }
  | {
      type: 'editor:setSaving'
      regionKey: string | null
    }

// Token used to mark our messages so we don't pick up unrelated
// postMessages from third-party scripts inside the imported doc.
const MSG_TOKEN = '__html_docs_iframe_v1__'

function reconstructHtml(html: string, regions: Record<string, string>): string {
  return html.replace(/\{\{(region-[a-z0-9]+)\}\}/gi, (m, key) => {
    return key in regions ? regions[key] : m
  })
}

/**
 * Build the iframe srcdoc by interpolating regions into the shell HTML
 * and injecting our bootstrap script before </body>. The bootstrap is
 * written as a literal string (not a separate file) so it's part of the
 * iframe's initial parse and runs deterministically after the doc.
 */
function buildSrcDoc(
  html: string,
  regions: Record<string, string>,
  readOnly: boolean,
  isBlank: boolean,
): string {
  const full = reconstructHtml(html, regions)
  const bootstrap = makeBootstrap(readOnly)
  // For blank docs, inject the same prose stylesheet ShadowDomViewer
  // uses so a doc looks identical across the View-mode toggle.
  // Imported docs leave isBlank false and bring their own CSS.
  const blankStyles = isBlank
    ? `<style data-html-docs-blank-doc-styles>${BLANK_DOC_STYLESHEET}</style>`
    : ''
  // Try to inject before </head> first (so the styles cascade into the
  // initial render); otherwise inject before </body> alongside the
  // bootstrap; otherwise append.
  let withStyles = full
  if (blankStyles) {
    if (/<\/head>/i.test(withStyles)) {
      withStyles = withStyles.replace(/<\/head>/i, `${blankStyles}</head>`)
    } else if (/<body[^>]*>/i.test(withStyles)) {
      withStyles = withStyles.replace(/(<body[^>]*>)/i, `$1${blankStyles}`)
    } else {
      withStyles = blankStyles + withStyles
    }
  }
  // Try to inject bootstrap before </body>; if there isn't one, append.
  if (/<\/body>/i.test(withStyles)) {
    return withStyles.replace(/<\/body>/i, `${bootstrap}</body>`)
  }
  return withStyles + bootstrap
}

function makeBootstrap(readOnly: boolean): string {
  // Self-contained IIFE: marks regions, wires events, listens for parent
  // messages. Plain ES5-flavored JS so it parses inside any imported doc
  // even if the doc never sets up a build step.
  return `<script data-html-docs-iframe-bootstrap="true">
(function(){
  if(window.__htmlDocsBootstrap)return;
  window.__htmlDocsBootstrap=true;
  var TOKEN=${JSON.stringify(MSG_TOKEN)};
  var READ_ONLY=${readOnly ? 'true' : 'false'};
  function post(msg){
    try{parent.postMessage(Object.assign({__token:TOKEN},msg),'*');}catch(e){}
  }
  function rectOf(el){
    var r=el.getBoundingClientRect();
    return {top:r.top,left:r.left,width:r.width,height:r.height};
  }
  // ── Editor styles (outline, active, comment indicator) ────────────
  var styleEl=document.createElement('style');
  styleEl.setAttribute('data-html-docs-editor-style','true');
  styleEl.textContent=[
    /* Notion-flavored editable region styling — no outline at rest, soft
       warm tint on hover, slightly stronger tint when focused. The
       previous saturated blue outline made the editor feel like a form.
       The tint is painted as a background-IMAGE layer, never background-color:
       background-color would replace the colour the doc itself painted, so a
       dark code block or coloured callout would flash near-white on hover. */
    '[data-editable-region]{outline:1px solid transparent;outline-offset:1px;transition:outline-color .12s ease;border-radius:3px;min-height:1em;}',
    '[data-editable-region]:hover{background-image:linear-gradient(rgba(55,53,47,0.04),rgba(55,53,47,0.04));}',
    '[data-editable-region]:focus{outline-color:rgba(55,53,47,0.18);background-image:linear-gradient(rgba(55,53,47,0.05),rgba(55,53,47,0.05));}',
    '[data-editable-region].html-docs-active{outline-color:rgba(55,53,47,0.18);background-image:linear-gradient(rgba(55,53,47,0.05),rgba(55,53,47,0.05));}',
    '[data-editable-region].html-docs-saving{outline-color:rgba(217,119,6,0.4);outline-style:dashed;}',
    '[data-editable-region].html-docs-has-comments{position:relative;}',
    '[data-editable-region].html-docs-has-comments::after{content:"";position:absolute;top:-4px;right:-4px;width:10px;height:10px;background:hsl(45 93% 47%);border-radius:50%;border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.2);pointer-events:none;}',
    'mark.html-docs-comment-highlight{background:#fef08a;border-bottom:2px solid #eab308;padding:0 2px;margin:0 -2px;cursor:pointer;}',
    'mark.html-docs-comment-highlight:hover{background:#fde047;}',
  ].join('\\n');
  document.head.appendChild(styleEl);

  function setupRegion(el){
    if(el.__htmlDocsWired)return;
    el.__htmlDocsWired=true;
    var key=el.getAttribute('data-editable-region');
    if(!key)return;
    el.contentEditable=READ_ONLY?'false':'true';
    el.addEventListener('focus',function(){post({type:'editor:regionClick',regionKey:key,rect:rectOf(el),selectedText:''});});
    el.addEventListener('mouseup',function(){
      var sel=document.getSelection();
      var text=sel?sel.toString():'';
      if(text)post({type:'editor:regionClick',regionKey:key,rect:rectOf(el),selectedText:text});
    });
    var inputDebounce=null;
    el.addEventListener('input',function(){
      var content=el.innerHTML;
      if(inputDebounce)clearTimeout(inputDebounce);
      inputDebounce=setTimeout(function(){
        post({type:'editor:regionInput',regionKey:key,content:content});
      },300);
    });
    el.addEventListener('blur',function(){
      if(inputDebounce){clearTimeout(inputDebounce);inputDebounce=null;}
      post({type:'editor:regionBlur',regionKey:key,content:el.innerHTML});
    });
    // Note: contextmenu is handled at the document level (see below) so
    // that right-clicks on JS-populated content with no region attribute
    // still fire our comment menu. Don't double-handle here.
    el.addEventListener('keydown',function(e){
      // Native execCommand for bold/italic/underline still works inside
      // contenteditable inside an iframe — nothing extra needed.
      if(e.key==='Escape')el.blur();
    });
    el.addEventListener('dragstart',function(e){e.preventDefault();});
  }

  function scanRegions(){
    var nodes=document.querySelectorAll('[data-editable-region]');
    for(var i=0;i<nodes.length;i++)setupRegion(nodes[i]);
  }

  // Initial wire + watch for late-arriving regions (e.g. doc JS that
  // mutates the DOM after DOMContentLoaded). Same observer also re-applies
  // comment highlights — SPA-style docs often replace innerHTML on tab
  // switches, which wipes out our <mark> wrappers; we put them back.
  scanRegions();
  var __reapplyScheduled=false;
  function scheduleReapply(){
    if(__reapplyScheduled)return;
    __reapplyScheduled=true;
    requestAnimationFrame(function(){
      __reapplyScheduled=false;
      scanRegions();
      if(__cachedHighlights.length){
        // Skip if every cached highlight is already present — avoids a
        // re-apply loop where our own mark insertion triggers the observer.
        var allPresent=true;
        for(var i=0;i<__cachedHighlights.length;i++){
          var h=__cachedHighlights[i];
          if(!document.querySelector('mark.html-docs-comment-highlight[data-comment-id="'+CSS.escape(h.commentId)+'"]')){allPresent=false;break;}
        }
        if(!allPresent)reapplyAllHighlights();
      }
    });
  }
  try{
    new MutationObserver(scheduleReapply).observe(document.body,{childList:true,subtree:true});
  }catch(e){}

  // Forward every mousedown to the parent so popovers/context-menus can
  // dismiss on outside click. Otherwise clicks inside the iframe never
  // fire the parent document's mousedown listener and the menu stays open.
  document.addEventListener('mousedown',function(){post({type:'editor:iframeMousedown'});},true);

  // Comment-highlight click delegation (marks are wrapped around text
  // nodes and don't get individual handlers).
  document.addEventListener('click',function(e){
    var t=e.target;
    while(t&&t!==document.body){
      if(t.tagName==='MARK'&&t.classList&&t.classList.contains('html-docs-comment-highlight')){
        var id=t.getAttribute('data-comment-id');
        if(id)post({type:'editor:commentClick',commentId:id});
        return;
      }
      t=t.parentNode;
    }
  });

  // Document-level contextmenu fallback. The per-region handler installed
  // by setupRegion only fires for [data-editable-region] elements; lots of
  // imported docs build content dynamically (JS templates, SPA frameworks)
  // and that content has no region attribute. Without this, right-clicking
  // on dynamic content gets the browser's native menu instead of our
  // comment menu, and users can't comment on big chunks of the doc.
  //
  // Strategy: walk up from the clicked target. If we find an ancestor with
  // data-editable-region, use its key. Otherwise use the closest ancestor
  // id (or empty) so the parent can still surface a comment dialog tied
  // to the document. Either way we suppress the native menu so users don't
  // get a confusing double-right-click experience.
  // Compute the zero-based occurrence index of the selected text within
  // the document, counting matches up to (and including) the position
  // immediately after the user's selection. This is the disambiguator we
  // send to the parent and persist on the comment so the same text
  // repeated in many places (e.g. AVGO across daily trading cards)
  // doesn't collapse to "first match" on highlight.
  function occurrenceOfSelection(text){
    if(!text)return 0;
    var sel=document.getSelection();
    if(!sel||!sel.rangeCount)return 0;
    var range=sel.getRangeAt(0);
    // Walk all text nodes in document order. For each, count how many
    // matches appear, stopping at the node containing the selection end
    // so partial-occurrence at the cursor is excluded.
    var count=0;
    var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null);
    var node,reachedEnd=false;
    var endNode=range.endContainer;
    var endOffset=range.endOffset;
    while((node=walker.nextNode())){
      var content=node.textContent||'';
      var sliceEnd=content.length;
      if(node===endNode){
        sliceEnd=endOffset;
        reachedEnd=true;
      }
      var slice=content.slice(0,sliceEnd);
      var idx=-1;
      while((idx=slice.indexOf(text,idx+1))!==-1)count++;
      if(reachedEnd)break;
    }
    // The count includes the user's own selection; we want the index
    // (0-based) of that occurrence — which is count - 1 when count > 0.
    return Math.max(0,count-1);
  }

  // ── Selection broadcast ──────────────────────────────────────────
  // Tell the parent whenever the user's selection inside the iframe
  // changes, so the chat panel knows what they're focused on. We
  // debounce with rAF + a 120ms trailing timer because selectionchange
  // fires on every mouse-move during a drag-select.
  var selPostTimer=null;
  function regionKeyForNode(node){
    var t=node;
    while(t&&t!==document.body){
      if(t.getAttribute){
        var k=t.getAttribute('data-editable-region');
        if(k)return k;
      }
      t=t.parentNode;
    }
    return '';
  }
  document.addEventListener('selectionchange',function(){
    if(selPostTimer)clearTimeout(selPostTimer);
    selPostTimer=setTimeout(function(){
      var sel=document.getSelection();
      var text=sel?sel.toString():'';
      if(!text||text.trim().length<2){
        post({type:'editor:selection',regionKey:'',text:''});
        return;
      }
      var anchor=sel.anchorNode;
      if(!anchor){
        post({type:'editor:selection',regionKey:'',text:''});
        return;
      }
      var key=regionKeyForNode(anchor.nodeType===1?anchor:anchor.parentNode);
      if(!key){
        post({type:'editor:selection',regionKey:'',text:''});
        return;
      }
      post({type:'editor:selection',regionKey:key,text:text});
    },120);
  });

  document.addEventListener('contextmenu',function(e){
    var sel=document.getSelection();
    var text=sel?sel.toString():'';
    var t=e.target;
    var regionKey='';
    while(t&&t!==document.body){
      if(t.getAttribute){
        var k=t.getAttribute('data-editable-region');
        if(k){regionKey=k;break;}
      }
      t=t.parentNode;
    }
    // No region match — only suppress the native menu when there's a
    // selection to comment on. Right-clicking empty whitespace shouldn't
    // disable the native menu entirely.
    if(!regionKey&&!text)return;
    e.preventDefault();
    post({
      type:'editor:contextMenu',
      regionKey:regionKey,
      x:e.clientX,
      y:e.clientY,
      selectedText:text,
      anchorOffset:occurrenceOfSelection(text),
    });
  });

  // ── Parent → iframe message handlers ──────────────────────────────
  function setRegion(key,content){
    var el=document.querySelector('[data-editable-region="'+CSS.escape(key)+'"]');
    if(!el)return;
    if(document.activeElement===el)return; // don't clobber active edit
    if(el.innerHTML===content)return;
    el.innerHTML=content;
  }
  function setActive(key){
    var nodes=document.querySelectorAll('[data-editable-region].html-docs-active');
    for(var i=0;i<nodes.length;i++)nodes[i].classList.remove('html-docs-active');
    if(!key)return;
    var el=document.querySelector('[data-editable-region="'+CSS.escape(key)+'"]');
    if(el)el.classList.add('html-docs-active');
  }
  function setSaving(key){
    var nodes=document.querySelectorAll('[data-editable-region].html-docs-saving');
    for(var i=0;i<nodes.length;i++)nodes[i].classList.remove('html-docs-saving');
    if(!key)return;
    var el=document.querySelector('[data-editable-region="'+CSS.escape(key)+'"]');
    if(el)el.classList.add('html-docs-saving');
  }
  function setRegionsWithComments(keys){
    var existing=document.querySelectorAll('[data-editable-region].html-docs-has-comments');
    for(var i=0;i<existing.length;i++)existing[i].classList.remove('html-docs-has-comments');
    for(var j=0;j<keys.length;j++){
      var el=document.querySelector('[data-editable-region="'+CSS.escape(keys[j])+'"]');
      if(el)el.classList.add('html-docs-has-comments');
    }
  }
  function clearCommentHighlights(){
    var marks=document.querySelectorAll('mark.html-docs-comment-highlight');
    for(var i=0;i<marks.length;i++){
      var m=marks[i];
      var p=m.parentNode;
      if(!p)continue;
      var t=document.createTextNode(m.textContent||'');
      p.replaceChild(t,m);
      p.normalize();
    }
  }
  function applyCommentHighlight(regionKey,selectedText,commentId,anchorOffset){
    if(!selectedText)return false;
    // Empty regionKey = comment was placed on dynamic content with no
    // [data-editable-region] ancestor. Fall back to scanning the whole
    // document body so the highlight still appears.
    var roots;
    if(regionKey){
      var el=document.querySelector('[data-editable-region="'+CSS.escape(regionKey)+'"]');
      if(!el)return false;
      roots=[el];
    } else {
      roots=[document.body];
    }
    // anchorOffset is the zero-based occurrence we want to highlight.
    // Defaults to 0 (first match) for old comments persisted before the
    // anchor_offset column existed.
    var targetOccurrence=typeof anchorOffset==='number'?anchorOffset:0;
    var occurrencesSeen=0;
    for(var r=0;r<roots.length;r++){
      var root=roots[r];
      // Build a flat text representation of the root together with each
      // text node's offset into it, so we can match snippets that span
      // inline elements (<code>, <strong>, <a>, …). The previous
      // per-text-node indexOf silently dropped the highlight whenever a
      // user's selection crossed an inline boundary.
      var walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null);
      var segments=[];
      var flat='';
      var node;
      while((node=walker.nextNode())){
        // Skip text inside an existing highlight (don't double-wrap).
        var inMark=false;
        var anc=node.parentNode;
        while(anc&&anc!==root){
          if(anc.nodeType===1&&anc.tagName==='MARK'&&anc.classList&&anc.classList.contains('html-docs-comment-highlight')){inMark=true;break;}
          anc=anc.parentNode;
        }
        if(inMark)continue;
        var text=node.textContent||'';
        var start=flat.length;
        flat+=text;
        segments.push({node:node,start:start,end:flat.length});
      }
      // Find the targetOccurrence-th occurrence in this root's flat text.
      var matchStart=-1;
      var pos=flat.indexOf(selectedText);
      while(pos!==-1){
        if(occurrencesSeen===targetOccurrence){matchStart=pos;break;}
        occurrencesSeen++;
        pos=flat.indexOf(selectedText,pos+1);
      }
      if(matchStart<0)continue;
      var matchEnd=matchStart+selectedText.length;
      // Wrap each overlapping text-node slice in its own <mark>; adjacent
      // marks render as one continuous highlight. splitText only shortens
      // the current node, so other entries in the segments list stay valid.
      for(var s=0;s<segments.length;s++){
        var seg=segments[s];
        if(seg.end<=matchStart)continue;
        if(seg.start>=matchEnd)break;
        var localStart=Math.max(0,matchStart-seg.start);
        var localEnd=Math.min(seg.end-seg.start,matchEnd-seg.start);
        var target=seg.node;
        if(localStart>0)target=target.splitText(localStart);
        var matchLen=localEnd-localStart;
        if(target.length>matchLen)target.splitText(matchLen);
        var mark=document.createElement('mark');
        mark.className='html-docs-comment-highlight';
        mark.setAttribute('data-comment-id',commentId);
        var p=target.parentNode;
        if(p){p.insertBefore(mark,target);mark.appendChild(target);}
      }
      return true;
    }
    return false;
  }
  // Cache the last set of highlights so we can re-apply when the doc's
  // own scripts rebuild the DOM (e.g. SPA-style innerHTML refreshes that
  // wipe out our <mark> wrappers).
  var __cachedHighlights=[];
  function reapplyAllHighlights(){
    clearCommentHighlights();
    for(var i=0;i<__cachedHighlights.length;i++){
      var h=__cachedHighlights[i];
      applyCommentHighlight(h.regionKey,h.selectedText,h.commentId,h.anchorOffset);
    }
  }
  window.addEventListener('message',function(e){
    var d=e.data;
    if(!d||d.__token!==TOKEN)return;
    switch(d.type){
      case 'editor:setRegion':setRegion(d.regionKey,d.content);break;
      case 'editor:setReadOnly':
        READ_ONLY=!!d.readOnly;
        var nodes=document.querySelectorAll('[data-editable-region]');
        for(var i=0;i<nodes.length;i++)nodes[i].contentEditable=READ_ONLY?'false':'true';
        break;
      case 'editor:setActiveRegion':setActive(d.regionKey);break;
      case 'editor:setSaving':setSaving(d.regionKey);break;
      case 'editor:setRegionsWithComments':setRegionsWithComments(d.regionKeys);break;
      case 'editor:setCommentHighlights':
        __cachedHighlights=Array.isArray(d.highlights)?d.highlights.slice():[];
        reapplyAllHighlights();
        break;
      case 'editor:scrollToHighlight':
        var m=document.querySelector('mark.html-docs-comment-highlight[data-comment-id="'+CSS.escape(d.commentId)+'"]');
        if(m){
          m.scrollIntoView({behavior:'smooth',block:'center'});
          var orig=m.style.backgroundColor;
          m.style.backgroundColor='#fde047';
          setTimeout(function(){m.style.backgroundColor=orig;},1500);
        }
        break;
    }
  });

  // Tell the parent we're ready so it can flush queued setRegion messages.
  post({type:'editor:ready'});
})();
</script>`
}

export function IframeDocViewer({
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
  onCommentHighlightClick,
  onSelectionChange,
  activeHighlightCommentId,
  isBlank = false,
}: IframeDocViewerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const readyRef = useRef(false)
  const pendingMessagesRef = useRef<ParentMsg[]>([])
  const lastSavedContentRef = useRef<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState<string | null>(null)
  const previousRegionsRef = useRef<Record<string, string>>({})

  // Keep callbacks in refs so we don't have to rebuild the iframe when they
  // change — only `html` and `documentId` should rebuild srcdoc.
  const onRegionChangeRef = useRef(onRegionChange)
  const onRegionFocusRef = useRef(onRegionFocus)
  const onContextMenuRef = useRef(onContextMenu)
  const onCommentHighlightClickRef = useRef(onCommentHighlightClick)
  const onSelectionChangeRef = useRef(onSelectionChange)
  useEffect(() => {
    onRegionChangeRef.current = onRegionChange
    onRegionFocusRef.current = onRegionFocus
    onContextMenuRef.current = onContextMenu
    onCommentHighlightClickRef.current = onCommentHighlightClick
    onSelectionChangeRef.current = onSelectionChange
  }, [onRegionChange, onRegionFocus, onContextMenu, onCommentHighlightClick, onSelectionChange])

  // srcdoc is computed once per html change. We don't include `regions` in
  // the deps because once the iframe is alive we push region updates via
  // postMessage instead of rebuilding the doc — which would lose focus,
  // scroll position, and any client-side state from the doc's own scripts
  // (e.g. Chart.js instances, slide indices, etc.).
  const srcDoc = useMemo(
    () => buildSrcDoc(html, regions, readOnly, isBlank),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [html, readOnly, isBlank],
  )

  const send = useCallback((msg: ParentMsg) => {
    const w = iframeRef.current?.contentWindow
    if (!w || !readyRef.current) {
      pendingMessagesRef.current.push(msg)
      return
    }
    w.postMessage({ ...msg, __token: MSG_TOKEN }, '*')
  }, [])

  const flushPending = useCallback(() => {
    const w = iframeRef.current?.contentWindow
    if (!w) return
    const queued = pendingMessagesRef.current
    pendingMessagesRef.current = []
    for (const msg of queued) {
      w.postMessage({ ...msg, __token: MSG_TOKEN }, '*')
    }
  }, [])

  const saveRegion = useCallback(
    async (regionKey: string, content: string) => {
      if (lastSavedContentRef.current[regionKey] === content) return
      setIsSaving(regionKey)
      try {
        await updateRegion(documentId, regionKey, content)
        lastSavedContentRef.current[regionKey] = content
        onRegionChangeRef.current?.(regionKey, content)
      } catch (e) {
        console.error('[iframe-doc-viewer] save failed:', e)
      } finally {
        setIsSaving(null)
      }
    },
    [documentId],
  )

  // Listen for messages from the iframe.
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const data = e.data as Record<string, unknown> | null
      if (!data || data.__token !== MSG_TOKEN) return
      // Opaque sandboxed srcdoc messages have origin "null". Bind them to the
      // exact child WindowProxy instead of trusting an origin string or token.
      if (e.source !== iframeRef.current?.contentWindow) return

      const msg = data as IframeMsg
      switch (msg.type) {
        case 'editor:ready':
          readyRef.current = true
          flushPending()
          // On ready, push the full set of side-state into the iframe.
          send({ type: 'editor:setActiveRegion', regionKey: activeRegion ?? null })
          send({
            type: 'editor:setRegionsWithComments',
            regionKeys: Array.from(regionsWithComments),
          })
          send({ type: 'editor:setCommentHighlights', highlights: commentHighlights })
          break

        case 'editor:regionClick':
          onRegionFocusRef.current?.(msg.regionKey)
          break

        case 'editor:regionInput':
          // Debounced save scheduled by the iframe — this fires every 300ms
          // while typing.
          saveRegion(msg.regionKey, msg.content)
          break

        case 'editor:regionBlur':
          // Final save on blur, regardless of debounce state.
          saveRegion(msg.regionKey, msg.content)
          break

        case 'editor:contextMenu': {
          const iframeRect = iframeRef.current?.getBoundingClientRect()
          if (!iframeRect) return
          // Translate iframe-viewport coords into the parent viewport.
          onContextMenuRef.current?.({
            x: iframeRect.left + msg.x,
            y: iframeRect.top + msg.y,
            regionKey: msg.regionKey,
            selectedText: msg.selectedText,
            anchorOffset: msg.anchorOffset,
          })
          break
        }

        case 'editor:commentClick':
          onCommentHighlightClickRef.current?.(msg.commentId)
          break

        case 'editor:selection':
          if (!msg.text || !msg.regionKey) {
            onSelectionChangeRef.current?.(null)
          } else {
            onSelectionChangeRef.current?.({
              regionKey: msg.regionKey,
              text: msg.text,
            })
          }
          break
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
    // We capture activeRegion / regionsWithComments / commentHighlights from
    // the closure on `editor:ready` — subsequent changes are pushed by the
    // dedicated effects below, so we don't need them in deps here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flushPending, send, saveRegion])

  // When the html changes (rare — full re-render of doc), the iframe gets
  // a fresh srcdoc, so reset our ready/saved trackers.
  useEffect(() => {
    readyRef.current = false
    pendingMessagesRef.current = []
    lastSavedContentRef.current = { ...regions }
    previousRegionsRef.current = { ...regions }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, documentId])

  // Push remote region updates (typing by another user via Liveblocks, or
  // server-driven re-fetches) into the iframe.
  useEffect(() => {
    if (!readyRef.current) return
    Object.entries(regions).forEach(([key, content]) => {
      const prev = previousRegionsRef.current[key]
      if (prev === content) return
      // Skip echoes of our own writes.
      if (lastSavedContentRef.current[key] === content) return
      send({ type: 'editor:setRegion', regionKey: key, content })
      lastSavedContentRef.current[key] = content
    })
    previousRegionsRef.current = { ...regions }
  }, [regions, send])

  // Push side-state updates.
  useEffect(() => {
    if (!readyRef.current) return
    send({ type: 'editor:setReadOnly', readOnly })
  }, [readOnly, send])

  useEffect(() => {
    if (!readyRef.current) return
    send({ type: 'editor:setActiveRegion', regionKey: activeRegion ?? null })
  }, [activeRegion, send])

  useEffect(() => {
    if (!readyRef.current) return
    send({
      type: 'editor:setRegionsWithComments',
      regionKeys: Array.from(regionsWithComments),
    })
  }, [regionsWithComments, send])

  useEffect(() => {
    if (!readyRef.current) return
    send({ type: 'editor:setCommentHighlights', highlights: commentHighlights })
  }, [commentHighlights, send])

  useEffect(() => {
    if (!readyRef.current || !activeHighlightCommentId) return
    send({ type: 'editor:scrollToHighlight', commentId: activeHighlightCommentId })
  }, [activeHighlightCommentId, send])

  // Mirror the local "currently saving X" state into the iframe so the
  // dashed amber outline shows up on the active region while the write
  // is in flight — same UX cue the shadow-DOM viewer has.
  useEffect(() => {
    if (!readyRef.current) return
    send({ type: 'editor:setSaving', regionKey: isSaving })
  }, [isSaving, send])

  return (
    <div className="relative min-h-[400px] w-full isolate">
      <iframe
        ref={iframeRef}
        srcDoc={srcDoc}
        // Never combine allow-scripts with allow-same-origin for untrusted
        // srcdoc content: that lets the child escape the sandbox and reach the
        // application origin. The bootstrap communicates only via postMessage.
        sandbox="allow-scripts allow-popups allow-forms"
        className="block h-[80vh] w-full border-0 bg-white"
        title="Document editor"
      />
      {isSaving && (
        <div className="pointer-events-none absolute right-3 top-3 rounded-full bg-amber-500/90 px-2 py-1 text-xs text-white shadow">
          Saving…
        </div>
      )}
    </div>
  )
}
