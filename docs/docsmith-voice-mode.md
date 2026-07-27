# Docsmith Voice Mode

## Product goal

Docsmith should feel like another collaborator in the document rather than a
chatbot beside it. The host can talk naturally, see Docsmith listening and
speaking, watch its cursor move to the passage under discussion, and ask it to
make an explicit change through the same durable editing paths used by the
human editor.

Voice mode is additive. Typed Docsmith chat, comments, version history, undo,
region collaboration, and structured-document collaboration continue to work.

## Experience

1. The user opens **Talk to Docsmith** from the document toolbar.
2. A paperclip character appears with five amplitude-driven mouth frames,
   blinking eyes, expressive brows, and distinct listening, thinking, working,
   speaking, interrupted, reconnecting, and muted motion states.
3. Starting voice requests microphone access from a direct user gesture.
4. Docsmith joins the document's Supabase presence topic as a separate
   participant. Its paperclip avatar appears in the collaborator stack.
5. When Docsmith reads, points, comments, or edits, its labeled cursor moves to
   the stable region key or structured node ID involved. Collaborators in other
   tabs receive the same cursor broadcasts.
6. The user can speak over Docsmith to interrupt it, mute the microphone, stop
   the session, collapse the character while it keeps listening, or type a
   message into the same live voice conversation.
7. The latest transcript stays on the device. Raw audio is not persisted by
   HTML Docs.

## Realtime architecture

```mermaid
flowchart LR
  Host["Host microphone"] -->|"WebRTC audio"| Realtime["OpenAI Realtime API<br/>gpt-realtime-2.1"]
  Realtime -->|"Remote audio stream"| Analyzer["Web Audio analyser"]
  Analyzer -->|"Smoothed RMS level"| Character["Paperclip mouth frames"]
  Realtime <-->|"Ordered data-channel events"| Runtime["Docsmith browser runtime"]
  Runtime --> Tools["Bounded document tools"]
  Tools --> Regions["Region server actions"]
  Tools --> Structured["Structured transactions"]
  Tools --> Comments["Comment server action"]
  Runtime --> Presence["Supabase presence + cursor broadcast"]
  TokenRoute["/api/realtime/session"] -->|"short-lived client secret"| Runtime
  TokenRoute -->|"server API key"| OpenAISecrets["OpenAI client secrets API"]
```

The standard OpenAI API key remains on the server. The session route
authenticates the user, resolves document access, debits the existing Docsmith
credit allowance, attaches a privacy-preserving safety identifier, and returns
only a short-lived client secret.

The browser uses the secret to establish a direct WebRTC connection. Audio does
not pass through the HTML Docs server. The WebRTC data channel carries session
updates, live transcripts, response lifecycle events, and function calls.

## Editing arbitrary imported HTML

Imported HTML already has the right semantic seam: the parser turns editable
blocks into stable `data-editable-region` keys while preserving the surrounding
page shell and its CSS. Voice mode uses that seam rather than querying arbitrary
DOM selectors.

The Realtime model receives a fresh keyed representation:

```text
[h1 region:region-a1b2] Quarterly review
[p region:region-c3d4] Revenue grew...
```

It can then use:

- `read_document`: refresh the complete keyed context before making a claim or
  planning an edit.
- `get_editor_focus`: resolve phrases such as “this paragraph” from the host's
  live cursor and selection.
- `focus_region`: move the visible Docsmith cursor without editing.
- `apply_region_commands`: apply exact visible-text ranges for inline marks or
  passage replacement, or convert a block to a semantic title, heading,
  paragraph, list, quote, callout, todo, or code block. It can also use the
  human toolbar's bounded wrapper styles for alignment, indentation, line
  spacing, and block colors. Non-empty ranges carry verbatim `expectedText`,
  so a concurrent edit conflicts instead of being overwritten.
- `replace_region`: replace one region's safe inner HTML after an explicit
  request. The write includes the locally observed prior content and fails
  closed if a collaborator changed the block.
- `insert_blocks`: add headings, paragraphs, lists, callouts, diagrams, or
  tables after a stable region. The shell update is conditional on the shell
  still matching the version Docsmith read.
- `add_comment`: leave durable, passage-anchored review feedback.

The outer HTML shell is untouched for a replacement, so imported document
layout, scripts restored by the interactivity layer, and styles continue to
work. New blocks use the existing allowlisted Docsmith insertion path.

## Structured documents

Structured documents expose stable semantic node IDs rather than region keys.
Voice mode switches tool surfaces at session setup and offers
`apply_structured_commands` instead of region replacement.

Commands are prepared through the existing structured proposal transaction
service, which records target hashes and attributes. They are then applied to
the live editor as one undoable transaction. If another collaborator changed a
target, the command conflicts rather than overwriting their work.

Supported operations include replacing exact text ranges, inserting or deleting
nodes, moving nodes, changing node type or attributes, applying/removing inline
marks, and changing the document theme. Inline marks cover bold, italic,
underline, strike, code, links, highlights, text color/background, font family,
font size, and bounded line height.

Typed Docsmith chat uses the same region and structured command engines.
External agents use `GET /api/v1/docs/:id/editor` and
`POST /api/v1/docs/:id/editor/commands`, so every Docsmith surface shares one
range model, safety policy, and conflict behavior.

## Collaboration and cursor tracking

While voice is active, the browser opens a second presence connection on the
document's existing Supabase topic with an identity such as
`docsmith:<host-user-id>`. This makes Docsmith observable as an actual
participant without pretending its actions came from the host.

Tool activity resolves a stable region/node to content-space coordinates in the
document scroll container. Cursor movement is animated locally and broadcast to
other collaborators. The same existing remote-cursor layer renders it, so
scrolling and different viewport sizes remain aligned.

For range work, the resolver also produces one or more selection rectangles.
The active browser renders a translucent Docsmith selection before applying the
command, and broadcasts document-relative rectangles through Supabase presence.
Other collaborators therefore see both the arrow and the selected passage in
the Google Docs-style editor and the imported-HTML/Notion editor.

When Supabase presence is unavailable (for example, a Liveblocks-configured
deployment), the voice dock renders an equivalent local cursor overlay.

## Conversation behavior and safety

The session prompt defines a simple autonomy boundary:

- Discussion, review, questions, and brainstorming are read-only.
- An explicit change request or clear agreement authorizes the smallest
  in-scope document mutation.
- Docsmith must read the fresh document before claims and edits.
- Docsmith points to its target before changing it.
- Tool success, not model narration, determines whether a change occurred.
- Region writes and structured commands fail closed on concurrent changes.
- Every accepted Docsmith command batch creates a forced recovery version
  before mutation; failed version capture prevents the edit.
- The Realtime session receives only tools compatible with the document engine
  and the user's resolved edit permission.

Semantic VAD lets the user speak naturally and interrupt a response. At 54
minutes the browser creates a fresh short-lived session, reinjects the latest
document context and a bounded transcript continuation, and keeps the
microphone session continuous.

## Validation plan

### Static and build checks

- Type-check the Next.js application and workspace editor packages.
- Run ESLint on every new and touched module.
- Run the production Next.js build to validate server/client boundaries.

### Browser checks

- Open an owned imported-HTML document and start voice from a user gesture.
- Confirm the browser receives only an ephemeral `ek_` credential.
- Speak through at least two turns and verify semantic interruption.
- Verify mouth frames follow actual remote-audio amplitude rather than a fixed
  timer.
- Ask Docsmith to point to a paragraph and confirm cursor alignment while
  scrolling.
- Open a second browser session and confirm Docsmith appears in presence and
  its cursor is visible.
- Ask for a replacement, insertion, and comment; confirm persistence, live
  rendering, and undo behavior.
- Introduce a concurrent edit before a replacement and confirm the voice edit
  conflicts safely.
- Repeat on a structured document and verify a command set applies as one
  structured transaction.
- Exercise mute, typed fallback, interrupt, collapse, reconnect, stop, and
  microphone denial.

### Operational checks

- Confirm `OPENAI_API_KEY` is present in each deployment environment.
- Confirm the OpenAI project has Realtime model access and adequate audio token
  limits.
- Monitor session-token failures, Realtime connection failures, tool conflicts,
  and session duration/cost.
- Keep the model alias in one server constant so a future Realtime upgrade can
  be evaluated without changing the browser protocol layer.
