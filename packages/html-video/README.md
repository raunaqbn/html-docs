# HTML Video

`@html-docs/html-video` is the deterministic rendering core behind HTML Docs' generated-video feature. A language model authors ordinary HTML, CSS, and a small seek-driven JavaScript function. This package validates that source, opens it in an isolated Chromium page, seeks to every frame, and pipes PNG frames into FFmpeg.

The model is the author, not the renderer. The renderer is fully local and open source: Puppeteer/Chromium produces pixels and FFmpeg encodes MP4, WebM, or GIF. A hosted service is optional operational infrastructure, not part of the composition format.

## Composition contract

Every composition is a versioned JSON object with dimensions, frame rate, duration, HTML, CSS, script, scenes, assets, and user-overridable variables. Its script registers one API:

```js
window.__HTML_VIDEO__ = {
  renderFrame({ root, timeMs, progress, variables }) {
    root.querySelector('.title').style.opacity = String(Math.min(1, timeMs / 500))
  },
}
```

Calling `renderFrame` at the same timestamp must always produce the same pixels. Wall clocks, unseeded randomness, timers, network calls, self-playing CSS animations, storage access, and runtime imports are rejected. The app also captures the same timestamp twice and compares the PNG bytes before it starts a full render.

## Pipeline

1. An owner writes a motion brief in the document editor or opts into a video while generating a document.
2. OpenAI, Claude, or an OpenAI-compatible local model authors the composition JSON from that brief and document context.
3. Static validation checks the schema, scene bounds, deterministic-code rules, and unsafe markup.
4. Browser validation seeks representative scene boundaries and verifies repeated-frame determinism.
5. Chromium captures each frame; FFmpeg encodes it; Supabase Storage receives the MP4 and poster.
6. HTML Docs inserts an atomic `<video>` block and keeps the editable composition and immutable render records linked in Postgres.

## Authoring configuration

- Default OpenAI: set `OPENAI_API_KEY`; optionally set `VIDEO_AUTHOR_MODEL`.
- Claude: set `VIDEO_AUTHOR_PROVIDER=claude` and `ANTHROPIC_API_KEY`.
- Ollama, vLLM, LM Studio, or another OpenAI-compatible server: set `VIDEO_AUTHOR_BASE_URL` (including `/v1`) and `VIDEO_AUTHOR_MODEL`. `VIDEO_AUTHOR_API_KEY` is optional for local servers.
- Set `HTML_VIDEO_CHROMIUM_PATH` or `HTML_VIDEO_FFMPEG_PATH` only when automatic binary discovery is unsuitable.

Run the database migration in `scripts/sql/html_video.sql`. The app lazily creates the public `doc-videos` storage bucket for rendered media; source compositions remain behind server-side access.

## CLI development loop

```bash
pnpm --filter @html-docs/html-video cli check fixtures/hello.json
pnpm --filter @html-docs/html-video cli snapshot fixtures/hello.json --at 0,1500,2999
pnpm --filter @html-docs/html-video cli render fixtures/hello.json --output /tmp/hello.mp4
```

The package API exposes the same `validateCompositionStatic`, `captureSnapshots`, and `renderComposition` functions used by the web action, so rendering can move to a queue or dedicated worker later without changing stored compositions or document embeds.
