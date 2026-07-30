---
name: HTML Docs
description: A paper-and-ink collaborative document workspace marked by precise citron annotation.
colors:
  paper: "#fafaf7"
  ink: "#151513"
  card: "#ffffff"
  muted-paper: "#f1f1ea"
  muted-ink: "#7c7b72"
  secondary-paper: "#e4e4da"
  secondary-ink: "#4b4a44"
  hairline: "rgba(21, 21, 19, 0.10)"
  citron-wash: "#f2edc0"
  citron-mark: "#f0dc55"
  citron-signal: "#ffd84d"
  success: "#4c8a55"
  success-wash: "#e1ede2"
  warning: "#96700f"
  warning-wash: "#f2ebd2"
  destructive: "#c24b2e"
  destructive-wash: "#f6e0d9"
  info: "#3e6796"
  info-wash: "#dfe8f3"
  code-paper: "#232320"
  code-ink: "#e8e8e2"
typography:
  display:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.14em"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.25
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  section: "40px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 12px"
    height: "36px"
  editorial-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  pill-accent:
    backgroundColor: "{colors.citron-wash}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  nav-tab-active:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "12px 16px"
---

# Design System: HTML Docs

## Overview

**Creative North Star: "The Editorial Workbench"**

HTML Docs should feel like a purposeful work surface where documents, decisions,
and operational evidence stay visible. Warm paper establishes calm, ink provides
structure, and citron behaves like a real editor's highlighter: rare, precise,
and attached to something actionable.

The system pairs editorial typography with compact application controls. Pages
can be information-dense, but hierarchy comes from ruled sections, clear labels,
and asymmetric grouping rather than a wall of interchangeable cards. The
backlink dashboard's deal-desk composition is a local expression of this world,
not a universal page template.

**Key Characteristics:**

- Warm, paper-like foundations instead of sterile white canvases
- Ink-led hierarchy with restrained citron annotation
- Serif editorial hierarchy paired with efficient sans-serif controls
- Fine rules, compact status stamps, and evidence-first information density
- Rounded but disciplined surfaces with accessible focus states

## Colors

The palette is a warm neutral field led by near-black ink, with citron reserved
for selection, action, and focus; semantic colors report status without
replacing text or icons.

### Primary

- **Editorial Ink:** The dominant text, icon, navigation, and high-emphasis
  action color.

### Secondary

- **Citron Wash:** Quiet selected and active-state backing.
- **Citron Mark:** The highlighter gesture for active decisions and meaningful
  progress.
- **Citron Signal:** The strongest focus indication; it is functional, not
  ornamental.

### Tertiary

- **Status Green, Amber, Red, and Blue:** Paired foreground-and-wash families for
  success, warning, destructive, and informational states. Status always keeps a
  textual label and, where practical, an icon.

### Neutral

- **Warm Paper:** The default page field; avoid substituting pure white for the
  whole canvas.
- **Clean Sheet:** Raised content surfaces, popovers, and cards.
- **Quiet Paper:** Muted rows, progress tracks, neutral pills, and low-emphasis
  grouping.
- **Pencil Gray:** Supporting copy, timestamps, and labels.
- **Hairline Ink:** Dividers and container borders that organize without
  dominating.
- **Code Slate / Code Chalk:** The dark reading surface and light ink used for
  code.

### Named Rules

**The Citron Annotation Rule.** Citron marks the current choice, next action, or
keyboard focus; it does not flood whole sections.

**The Never-Pure-Canvas Rule.** The page field stays warm paper even when cards
use a clean white sheet.

## Typography

**Display Font:** Source Serif 4 (with Georgia fallback)

**Body Font:** Inter (with system-ui fallback)

**Label/Mono Font:** Inter for labels; JetBrains Mono for code, paths, and
machine-readable values

**Character:** Source Serif gives headings the authority of an edited document;
Inter keeps application controls compact and legible. JetBrains Mono is used
sparingly where the content itself is technical.

### Hierarchy

- **Display:** Semibold serif with tight tracking for page-level titles and
  headline metrics.
- **Headline:** Semibold serif for major section titles.
- **Title:** Semibold serif for card and ledger headings.
- **Body:** Regular sans serif for instructions, descriptions, and dense
  operational content; favor readable measure and explicit leading.
- **Label:** Semibold, uppercase sans serif with generous tracking for eyebrows
  and tiny categorical markers.
- **Mono:** Compact monospace for routes, code, identifiers, and technical
  targets—not for ordinary prose.

### Named Rules

**The Document-and-Tool Rule.** Serif names the document or decision; sans serif
operates the tool around it.

## Layout

Product pages use centered, bounded work areas; the admin shell uses a
`max-width` of 72rem with 2rem horizontal page padding and a 2.5rem vertical
section rhythm. Internal surfaces commonly use 1.5rem padding, while dense table
rows and navigation use smaller 0.75–1rem intervals.

Responsive structure is content-led. Two- and four-column groups collapse to a
single readable flow below the large breakpoint (64rem), while tab navigation
and wide ledgers remain horizontally scrollable rather than compressing labels
beyond recognition. The observed breakpoint vocabulary is 40rem, 48rem, 64rem,
and 80rem.

**The Ruled Rhythm Rule.** Use spacing and hairline dividers to group related
evidence before adding another standalone container.

## Elevation & Depth

The product is flat by default. Depth comes primarily from paper-tone changes,
borders, and overlap; inputs may use a tiny one-pixel shadow and canonical cards
may use a restrained low shadow. High-contrast ink panels are tonal inversions,
not floating glass.

### Shadow Vocabulary

- **Input Trace** (`0 1px 2px 0 rgb(0 0 0 / 0.05)`): A barely visible edge under
  editable fields and outline controls.
- **Card Rest** (`0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 /
  0.1)`): The maximum default lift for a general card.

### Named Rules

**The Flat-by-Default Rule.** Prefer tonal separation and one-pixel rules;
reserve shadows for controls or surfaces that truly need lift.

## Shapes

The form language is gently rounded and practical. Controls use 6px corners,
small utility marks may use 4px, large content containers use 12px, and pills or
avatars are fully round. Borders are fine and translucent. Left-border callouts
are the one intentionally directional silhouette because they behave like an
editorial margin note.

## Components

Components feel tactile and confident without becoming glossy. Every interactive
control has a visible keyboard focus ring built from citron signal plus the
current border.

### Buttons

- **Shape:** Compact gently curved rectangle; the default control is 36px tall.
- **Primary:** Ink field with warm-paper text and medium-weight body type.
- **Hover / Focus:** Hover deepens the current surface; keyboard focus adds a
  three-pixel translucent citron ring and an explicit citron border.
- **Secondary / Outline / Ghost:** Secondary uses quiet paper, outline stays on
  the page field with a hairline and input trace, and ghost gains a tonal hover
  surface only.

### Chips

- **Style:** Fully rounded, compact status stamps. Accent chips use citron wash;
  semantic chips use a paired status wash and foreground.
- **State:** Labels remain textual. Icon, color, and copy reinforce one another;
  color never carries status alone.

### Cards / Containers

- **Corner Style:** Large content surfaces use 12px corners.
- **Background:** Clean sheet on warm paper; inverted ink panels are allowed for
  concentrated, high-signal summaries.
- **Shadow Strategy:** Usually border-only; use Card Rest only for a surface that
  needs real separation.
- **Border:** One-pixel hairline ink.
- **Internal Padding:** Commonly 24px, reduced to 20px for dense admin modules.

### Inputs / Fields

- **Style:** Transparent field, hairline input border, 6px corners, compact
  36px height.
- **Focus:** Citron border plus a three-pixel translucent citron ring.
- **Error / Disabled:** Destructive border/ring for invalid state; disabled
  controls keep their shape but reduce opacity and interaction.

### Navigation

Navigation uses sans-serif labels and rules instead of heavy containers. Admin
tabs are horizontally scrollable; the active tab keeps ink text and a
two-pixel ink underline. Quiet citron wash may identify selected navigation in
sidebar contexts.

### Editorial Callout

Callouts use a soft semantic wash and a four-pixel leading border, echoing a
margin annotation. They explain state or consequence; they are not decorative
promotional banners.

## Do's and Don'ts

### Do:

- **Do** use warm paper as the default field and clean white only for contained
  sheets.
- **Do** use citron for selected, actionable, or focused states.
- **Do** pair color-coded status with readable text and, when practical, an icon.
- **Do** let serif headings and metrics establish editorial hierarchy while
  sans-serif controls stay compact.
- **Do** preserve visible keyboard focus and horizontally scroll wide data
  structures on small screens.

### Don't:

- **Don't** turn the interface into a uniform grid of interchangeable cards when
  dividers and spatial hierarchy can express the relationship.
- **Don't** use citron as a large decorative background or generic brand wash.
- **Don't** replace the warm page field with pure white or cool gray.
- **Don't** use strong shadows, glass blur, or glossy gradients as default depth.
- **Don't** generalize a campaign surface's deal-desk composition into a
  product-wide template.
