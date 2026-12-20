# Backlink campaign admin dashboard

- **Scope:** `/admin/backlinks`, inside the existing authenticated admin shell.
- **Mode:** Operate.
- **Audience and job:** webdocs administrators checking acquisition progress,
  deciding what needs attention next, and opening the underlying placement or
  prospect without reading the raw campaign JSON.
- **Primary task:** See verified links, active submissions, outreach volume,
  referring-domain coverage, and the highest-priority next actions at a glance.
- **Source of truth:** Start with `campaign.example.json` and provision a private
  `marketing/backlinks/campaign.json` on the server. Git and Vercel uploads
  exclude the ledger. Without one the dashboard displays an empty state.
- **Direction:** An editorial deal desk: an asymmetric outcome strip leads into
  a prioritized action queue and a dense placement ledger. Paper, ink, and
  citron remain the visual authority. Status is communicated by text, icon, and
  color.
- **Memorable moment:** The campaign target is shown as a ruled acquisition
  track with verified referring domains, active editorial bets, and the next
  milestone sharing one line of sight.
- **Constraints:** Admin-only, server-rendered, no client credentials, no
  fabricated SEO metrics, responsive tables, keyboard-visible links, and useful
  empty states.
