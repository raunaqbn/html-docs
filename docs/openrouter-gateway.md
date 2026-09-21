# OpenRouter gateway

All chat-completion traffic to OpenAI- and Anthropic-hosted models egresses through
OpenRouter. One key, one billing surface, and models can be swapped without touching
integration code.

Everything goes through `lib/ai/openrouter.ts`. Do not add a call site that hits
`https://api.openai.com` or `https://api.anthropic.com` directly.

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | **yes** | Gateway credential. Without it, every AI feature below returns a 500. |
| `OPENROUTER_MODEL` | no | Default chat model. Falls back to `OPENAI_MODEL`, then `gpt-5.5`. |
| `OPENROUTER_CLAUDE_MODEL` | no | Claude model for Beautify. Falls back to `ANTHROPIC_MODEL`, then `claude-opus-4-8`. |
| `OPENROUTER_VISION_MODEL` | no | PDF vision conversion. Defaults to `gpt-4o`. |
| `OPENROUTER_WORKSPACE_ASK_MODEL` | no | Workspace "ask" answers. Falls back to `OPENAI_WORKSPACE_ASK_MODEL`, then `gpt-4o-mini`. |
| `OPENROUTER_SITE_URL` | no | Attribution in the openrouter.ai rankings. Defaults to `https://www.html-docs.com`. |
| `OPENAI_API_KEY` | **yes** | Still needed — but only for the three exempt workloads below. |

Model ids may be bare (`gpt-5.5`) and get auto-prefixed with the vendor
(`openai/gpt-5.5`). Anything containing a `/` is passed through untouched, so a
fully-qualified slug from any vendor works: `OPENROUTER_MODEL=google/gemini-2.5-pro`.

`ANTHROPIC_API_KEY` is no longer read anywhere.

## Exemptions — these stay on direct OpenAI

OpenRouter implements Chat Completions only. It serves no embeddings, audio, or
Realtime endpoint, so three workloads remain direct. Each call site carries a
`GATEWAY EXEMPTION` comment.

| Workload | Files |
| --- | --- |
| Embeddings (Workspace semantic search) | `lib/ai/embeddings.ts` |
| Whisper transcription | `app/api/transcribe/route.ts` |
| Realtime API (Docsmith voice mode) | `app/api/realtime/session/route.ts`, `lib/realtime/docsmith-realtime.ts` |

Meta/Muse (`MODEL_API_KEY`) and OpenInfer (`OPENINFER_API_KEY`) are separate
inference vendors, not OpenAI or Anthropic endpoints, so they keep their own
direct integrations.

## Two constraints to know before adding a call site

**1. Chat Completions only — no Responses API.** Always use `.chat(model)`. The
bare `provider(model)` callable in `@ai-sdk/openai` v2 defaults to the Responses
API and will fail against OpenRouter. `openrouterChatModel()` handles this.

**2. No Anthropic-native Messages API.** `new Anthropic({ baseURL })` cannot point
at OpenRouter. Claude is reached with an `anthropic/…` slug over Chat Completions.
Consequences for the Beautify Claude path:

- `thinking: { type: 'adaptive' }` → `reasoning: { effort: 'high' }`. OpenRouter
  converts effort to a budget of `min(max_tokens * 0.8, 128000)` — 51200 at our
  `max_tokens: 64000`. `max_tokens` must stay strictly above the budget or the
  response comes back empty with `finish_reason: "length"`.
- `stop_reason: 'refusal'` has no Chat Completions equivalent. A refusal now
  arrives as empty content rather than a distinct error message.

## Web search behavior change

OpenAI's provider-defined `webSearch` tool is a Responses-API feature and is
unavailable through the gateway. Web search now uses OpenRouter's `:online` model
suffix (shorthand for the `web` plugin), applied via
`openrouterChatModel(model, { webSearch: true })`.

The mechanism differs in ways that matter:

- OpenRouter searches server-side and **injects results into the prompt**. The
  model no longer emits a tool call, so there is no `webSearch` tool part in the
  response stream for the UI to render or for `backfillToolParts` to reconcile.
- The model cannot *decide* to search — search happens whenever the suffix is
  applied. In `app/api/chat/route.ts` that is gated on
  `knowledgeScope === 'internet'`; in `app/api/chat/create/route.ts` it is always on.
- Search is **billed per request** on top of token cost, so leaving it always-on
  in the create route is a cost decision worth revisiting.

Affected routes: `app/api/chat/route.ts`, `app/api/chat/create/route.ts`,
`lib/actions/comment-ai.ts`.

## Migrated call sites

Raw `fetch` → `OPENROUTER_CHAT_URL` + `openrouterHeaders()`:
`lib/beautify-core.ts` (GPT + Claude streaming), `lib/actions/documents.ts`
(Beautify, Claude Beautify, generate-from-prompt, brief refine),
`app/api/convert/route.ts`, `lib/export/google-docs-html.ts`,
`lib/pdf/vision-convert.ts`.

AI SDK → `openrouterChatModel()`: `app/api/chat/route.ts`,
`app/api/chat/create/route.ts`, `app/api/refine/route.ts`,
`app/api/transcribe/cleanup/route.ts`, `lib/search/answer.ts`,
`lib/actions/comment-ai.ts`.

## Desktop app

`apps/desktop/` already defaulted to OpenRouter before this change and was not
modified — see `src/main/store/settings-store.ts` and the attribution headers in
`src/main/agents/openai-compatible-adapter.ts`.

## Note on the AI SDK provider

This uses `createOpenAI({ baseURL })` rather than the official
`@openrouter/ai-sdk-provider` package, to avoid a new dependency and to match the
existing Meta/OpenInfer pattern in this repo. If we later want OpenRouter-specific
features — `plugins`, `reasoning_details` round-tripping, provider routing
preferences — the official provider is the cleaner path.
