# LossScope + ControlRoadmap vertical pilots

This package contains:

- `product-plan.html` — the shared product, launch, architecture, trust, and measurement plan.
- `lossscope/index.html` — interactive property-loss claim workspace prototype.
- `controlroadmap/index.html` — interactive MSP cybersecurity remediation prototype.
- `sources.json` — authoritative source manifest.
- `deployment.json` — production Vercel endpoints after publication.

Both products are deliberately static prototypes with fictional data. Browser interactions persist in localStorage. Local file selection in LossScope is never transmitted. Neither prototype should receive real claim or security data.

Regenerate:

```bash
node products/vertical-pilots-2026-07-27/generate.mjs
```

After deployment, embed endpoint URLs in the product plan:

```bash
LOSSSCOPE_URL=https://... CONTROLROADMAP_URL=https://... \
  node products/vertical-pilots-2026-07-27/generate.mjs
```
