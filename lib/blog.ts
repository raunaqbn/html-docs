export type ArticleSection = {
  heading: string
  paragraphs?: string[]
  bullets?: string[]
  code?: string
  codeLanguage?: 'html' | 'css' | 'js'
}

export type BlogArticle = {
  slug: string
  title: string
  description: string
  category: 'Foundations' | 'Accessibility' | 'Performance' | 'Publishing' | 'Collaboration'
  publishedAt: string
  updatedAt: string
  readingTime: string
  featured?: boolean
  takeaway: string
  sections: ArticleSection[]
  sources: { label: string; href: string }[]
}

const htmlStandard = 'https://html.spec.whatwg.org/'
const waiTutorials = 'https://www.w3.org/WAI/tutorials/'
const webDev = 'https://web.dev/'
const googleSearchDocs = 'https://developers.google.com/search/docs'

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    slug: 'semantic-html-guide',
    title: 'How to Write Semantic HTML That Stays Useful',
    description:
      'Choose elements for their meaning, build a clear document outline, and make your page easier to navigate, edit, and reuse.',
    category: 'Foundations',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    featured: true,
    takeaway: 'Use the element that describes the job of the content before reaching for a generic div.',
    sections: [
      {
        heading: 'Start with meaning, not appearance',
        paragraphs: [
          'Semantic HTML describes what a piece of content is. A heading is a heading, a navigation block is navigation, and a self-contained story is an article. CSS can change how any of those elements look; the markup should keep describing the content when the styles are removed.',
          'That separation pays off everywhere. Screen readers can expose useful landmarks, search engines can understand the page more reliably, and future editors can change a section without reverse-engineering a wall of generic containers.',
        ],
        bullets: [
          'Use header, main, nav, aside, and footer for major page regions.',
          'Use article for content that could stand on its own.',
          'Use section when the group has a meaningful heading.',
          'Use button for actions and a for navigation.',
        ],
      },
      {
        heading: 'Build the smallest honest structure',
        paragraphs: [
          'Do not replace every div with a semantic element. A div is correct when a wrapper has no meaning beyond layout or styling. The goal is an honest outline, not the maximum possible number of named elements.',
        ],
        codeLanguage: 'html',
        code: `<header>
  <nav aria-label="Primary">…</nav>
</header>
<main>
  <article>
    <h1>Quarterly product review</h1>
    <section aria-labelledby="results">
      <h2 id="results">Results</h2>
      …
    </section>
  </article>
</main>
<footer>…</footer>`,
      },
      {
        heading: 'Review the page without CSS',
        paragraphs: [
          'A useful final check is to disable styles or inspect the accessibility tree. The reading order should still make sense, every region should have a clear purpose, and interactive controls should still identify what they do.',
          'HTML Docs preserves this kind of structure when a page is imported, which makes region-level editing and review much easier than working with one opaque HTML blob.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Semantics', href: `${htmlStandard}dom.html#semantics-2` },
      { label: 'W3C WAI: Page structure', href: `${waiTutorials}page-structure/` },
    ],
  },
  {
    slug: 'accessible-html-forms',
    title: 'How to Build Accessible HTML Forms',
    description:
      'Connect every field to a label, group related controls, explain errors clearly, and make the full flow work from a keyboard.',
    category: 'Accessibility',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    featured: true,
    takeaway: 'A form is accessible when people can understand, complete, correct, and submit it without guessing.',
    sections: [
      {
        heading: 'Give every control a real label',
        paragraphs: [
          'Placeholder text is a hint, not a label. It disappears when someone types and often has weak contrast. Use a label whose for value matches the input id, or wrap the control inside the label.',
          'Choose the most specific input type available. Email, url, tel, date, and number fields give browsers and assistive technology more useful information and can trigger better mobile keyboards.',
        ],
        codeLanguage: 'html',
        code: `<label for="work-email">Work email</label>
<input
  id="work-email"
  name="email"
  type="email"
  autocomplete="email"
  aria-describedby="email-help"
  required
>
<p id="email-help">We will send the review link here.</p>`,
      },
      {
        heading: 'Group choices and explain constraints',
        paragraphs: [
          'Use fieldset and legend for related radio buttons or checkboxes. Put format requirements and limits beside the field before submission, then keep error messages close to the field when validation fails.',
        ],
        bullets: [
          'Do not rely on color alone to identify an error.',
          'Move focus to an error summary when a long form fails.',
          'Keep entered values after validation.',
          'Make the submit button say what happens next.',
        ],
      },
      {
        heading: 'Test the whole path with a keyboard',
        paragraphs: [
          'Tab through the form from the first field to the final action. Focus must remain visible, the order must match the visual flow, and custom widgets must support the same keyboard behavior users expect from native controls.',
          'Native HTML controls solve a surprising amount of this work. Customize them only when the product requirement is worth the added accessibility and maintenance cost.',
        ],
      },
    ],
    sources: [
      { label: 'W3C WAI: Forms tutorial', href: `${waiTutorials}forms/` },
      { label: 'WHATWG: Forms', href: `${htmlStandard}forms.html` },
    ],
  },
  {
    slug: 'html-heading-structure',
    title: 'How to Create a Clear HTML Heading Structure',
    description:
      'Turn a visual page into a dependable outline that helps readers scan, navigate, and understand the content.',
    category: 'Accessibility',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '6 min read',
    takeaway: 'Headings are the table of contents embedded in the page.',
    sections: [
      {
        heading: 'Write the outline before styling it',
        paragraphs: [
          'Most pages should have one clear h1 that names the page. Major ideas beneath it use h2, and details inside those sections use h3. The number describes hierarchy, not font size.',
          'A reader should be able to skim only the headings and still understand the argument. If the outline feels vague or repetitive, the body will usually feel that way too.',
        ],
      },
      {
        heading: 'Avoid skipped levels and decorative headings',
        paragraphs: [
          'Jumping from h2 to h4 suggests a missing level. Using a heading because it happens to be bold creates a false section in the document outline. Use CSS classes for appearance and reserve heading elements for sections.',
        ],
        codeLanguage: 'html',
        code: `<main>
  <h1>Migration plan</h1>
  <section>
    <h2>Current system</h2>
    <h3>Known constraints</h3>
  </section>
  <section>
    <h2>Proposed rollout</h2>
    <h3>Phase one</h3>
  </section>
</main>`,
      },
      {
        heading: 'Make headings do real navigation work',
        paragraphs: [
          'Add stable ids when headings need direct links. Keep the visible wording concise and specific. In long documents, a generated table of contents can link to those ids without creating a second navigation model.',
          'When an AI agent drafts the page, ask it to return the heading outline separately. Reviewing that outline first is a fast way to catch duplicated sections and missing transitions.',
        ],
      },
    ],
    sources: [
      { label: 'W3C WAI: Headings', href: `${waiTutorials}page-structure/headings/` },
      { label: 'WHATWG: Headings and sections', href: `${htmlStandard}sections.html#headings-and-sections` },
    ],
  },
  {
    slug: 'accessible-html-tables',
    title: 'How to Make HTML Tables Easy to Read',
    description:
      'Use captions, headers, scope, and responsive wrappers so dense data keeps its meaning on every screen.',
    category: 'Accessibility',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'A data cell is only useful when its row and column context remain available.',
    sections: [
      {
        heading: 'Use tables for data, not layout',
        paragraphs: [
          'A table represents information with relationships across rows and columns. It is the right tool for a pricing comparison, experiment results, or a financial statement. Page layout belongs in CSS grid or flexbox.',
          'Start with a caption that names the dataset. Use th for headers and td for data. For simple tables, scope="col" and scope="row" make those relationships explicit.',
        ],
        codeLanguage: 'html',
        code: `<div class="table-scroll" role="region" aria-label="Plan limits" tabindex="0">
  <table>
    <caption>Monthly publishing limits</caption>
    <thead>
      <tr><th scope="col">Plan</th><th scope="col">Pages</th></tr>
    </thead>
    <tbody>
      <tr><th scope="row">Starter</th><td>100</td></tr>
    </tbody>
  </table>
</div>`,
      },
      {
        heading: 'Keep complex tables honest',
        paragraphs: [
          'Multi-level headers may require id and headers attributes, but complexity itself is a signal. If readers need a legend to understand the grid, consider splitting it into smaller tables or offering a summary before it.',
        ],
        bullets: [
          'Align numbers consistently and identify units.',
          'Do not communicate status with color alone.',
          'Keep abbreviations explained in nearby text.',
          'Preserve header markup when exporting to another format.',
        ],
      },
      {
        heading: 'Plan for narrow screens',
        paragraphs: [
          'Large tables can scroll horizontally inside a labeled region. Avoid silently hiding columns on mobile because that removes information. If a card view replaces the table, ensure each value carries its label so the row context is not lost.',
        ],
      },
    ],
    sources: [
      { label: 'W3C WAI: Tables tutorial', href: `${waiTutorials}tables/` },
      { label: 'WHATWG: Tabular data', href: `${htmlStandard}tables.html` },
    ],
  },
  {
    slug: 'responsive-images-html',
    title: 'How to Serve Responsive Images in HTML',
    description:
      'Use width, height, srcset, sizes, picture, and loading hints to deliver sharp images without wasting bandwidth.',
    category: 'Performance',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    featured: true,
    takeaway: 'Give the browser enough information to choose the right image before layout begins.',
    sections: [
      {
        heading: 'Reserve space and describe the image',
        paragraphs: [
          'Set intrinsic width and height so the browser can calculate the aspect ratio before the file arrives. This reduces layout movement. Write alt text that communicates the image purpose; use an empty alt value when the image is purely decorative.',
        ],
        codeLanguage: 'html',
        code: `<img
  src="/report-960.webp"
  srcset="/report-480.webp 480w,
          /report-960.webp 960w,
          /report-1440.webp 1440w"
  sizes="(max-width: 720px) 100vw, 720px"
  width="1440"
  height="900"
  alt="HTML report with inline comments beside a revenue chart"
>`,
      },
      {
        heading: 'Use picture for art direction',
        paragraphs: [
          'Use srcset when the same image can be served at different resolutions. Use picture when the composition itself should change, such as a wide desktop screenshot becoming a tighter mobile crop.',
          'Do not lazy-load the primary image in the first viewport. Images farther down the page are good candidates for loading="lazy".',
        ],
      },
      {
        heading: 'Measure the actual transfer',
        paragraphs: [
          'Open the page on a narrow viewport with network throttling. Confirm the selected resource is close to the rendered size, modern formats are compressed appropriately, and the image does not delay the main content.',
        ],
        bullets: [
          'Keep text as HTML rather than baking it into an image.',
          'Use decoding="async" for non-critical images when appropriate.',
          'Compress from the source asset, not a previously compressed export.',
          'Provide a stable fallback src.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Images', href: `${htmlStandard}images.html` },
      { label: 'web.dev: Responsive images', href: `${webDev}articles/responsive-images` },
    ],
  },
  {
    slug: 'html-metadata-seo',
    title: 'How to Write HTML Metadata for Search and Sharing',
    description:
      'Create useful titles, descriptions, canonical URLs, and social cards without treating metadata as a bag of keywords.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'Metadata should accurately preview the page a person is about to open.',
    sections: [
      {
        heading: 'Start with the search result',
        paragraphs: [
          'The title should identify the page and distinguish it from neighboring pages. The meta description should summarize the useful outcome in plain language. Neither needs repeated keywords or a list of features.',
          'Keep a canonical URL when the same content is reachable through tracking parameters or multiple paths. Set the document language and viewport explicitly.',
        ],
        codeLanguage: 'html',
        code: `<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Accessible HTML Forms: A Practical Guide</title>
  <meta name="description" content="Build forms people can understand, complete, and correct from any device.">
  <link rel="canonical" href="https://example.com/guides/accessible-forms">
</head>`,
      },
      {
        heading: 'Make shared links understandable',
        paragraphs: [
          'Open Graph and X metadata influence how a link appears in chat and social feeds. Reuse the page title and description unless the channel genuinely needs a shorter version. The preview image should be legible at small sizes and should not promise content the page does not contain.',
        ],
      },
      {
        heading: 'Treat metadata as part of the release',
        paragraphs: [
          'Preview the result before shipping. Check for truncated or duplicated titles, accidental noindex directives, stale canonical hosts, and missing images. A beautiful page with generic metadata is hard to recognize after it leaves your site.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Document metadata', href: `${htmlStandard}semantics.html#semantics` },
      { label: 'Google Search: Title links', href: `${googleSearchDocs}/appearance/title-link` },
    ],
  },
  {
    slug: 'html-performance-checklist',
    title: 'A Practical HTML Performance Checklist',
    description:
      'Reduce render-blocking work, prioritize the first viewport, and ship a smaller page before reaching for complex tooling.',
    category: 'Performance',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    takeaway: 'The fastest resource is the one the page does not need.',
    sections: [
      {
        heading: 'Make the first HTML response useful',
        paragraphs: [
          'Put meaningful content in the server response instead of waiting for JavaScript to construct the page. Keep the DOM proportional to the interface, remove invisible duplicate layouts, and avoid shipping components that never appear.',
          'Inline only the tiny amount of critical CSS that earns its place. A giant inline stylesheet makes the HTML heavy and prevents the browser from caching it separately.',
        ],
      },
      {
        heading: 'Load scripts with intent',
        paragraphs: [
          'Use defer for classic scripts that can run after parsing. Module scripts defer by default. Third-party analytics, chat, and widgets should be reviewed like product dependencies because they compete with the page for network and main-thread time.',
        ],
        codeLanguage: 'html',
        code: `<link rel="stylesheet" href="/app.css">
<script type="module" src="/app.js"></script>

<!-- Connect early only when the origin is truly critical. -->
<link rel="preconnect" href="https://cdn.example.com" crossorigin>`,
      },
      {
        heading: 'Prioritize the visible experience',
        bullets: [
          'Do not lazy-load the likely largest image in the first viewport.',
          'Set image dimensions to reduce layout shifts.',
          'Subset and preload only the font files used immediately.',
          'Delay low-value embeds until the reader asks for them.',
          'Measure on a slower device and network, not only a fast laptop.',
        ],
        paragraphs: [
          'A checklist is not a score-chasing exercise. Focus on the delay a real reader feels: when the main content appears, when it stops moving, and when the primary action responds.',
        ],
      },
    ],
    sources: [
      { label: 'web.dev: Fast load times', href: `${webDev}fast/` },
      { label: 'WHATWG: Loading web pages', href: `${htmlStandard}browsers.html` },
    ],
  },
  {
    slug: 'html-page-structure-template',
    title: 'A Reusable HTML Page Structure for New Projects',
    description:
      'Begin with a small, valid document shell that supports accessibility, responsive design, metadata, and progressive enhancement.',
    category: 'Foundations',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '6 min read',
    takeaway: 'A dependable starter should be boring, explicit, and easy to extend.',
    sections: [
      {
        heading: 'Use a complete document shell',
        paragraphs: [
          'A starter should declare the doctype, language, character encoding, and viewport before adding application-specific markup. Keep the head understandable. Every tag should have a reason to exist.',
        ],
        codeLanguage: 'html',
        code: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Project title</title>
  <meta name="description" content="A precise summary of this page.">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header>…</header>
  <main id="main">…</main>
  <footer>…</footer>
  <script type="module" src="/app.js"></script>
</body>
</html>`,
      },
      {
        heading: 'Add capability only when the page needs it',
        paragraphs: [
          'Do not start every project with a large framework, icon font, analytics bundle, and animation library. Begin with the content and the one or two interactions the page actually requires. A smaller dependency surface is easier to audit and easier to hand off.',
        ],
      },
      {
        heading: 'Keep the starter valid over time',
        bullets: [
          'Run an HTML validator after structural changes.',
          'Test the skip link and keyboard focus.',
          'Check the page at narrow and wide widths.',
          'Confirm metadata uses the production host.',
          'Remove commented experiments before publishing.',
        ],
        paragraphs: [
          'Save the starter as a template only after it survives a real project. The best template captures patterns you have verified, not every pattern you might someday need.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Writing HTML documents', href: `${htmlStandard}syntax.html#writing-html-documents` },
      { label: 'W3C WAI: Page structure', href: `${waiTutorials}page-structure/` },
    ],
  },
  {
    slug: 'html-links-buttons',
    title: 'Links or Buttons? How to Choose the Right HTML Control',
    description:
      'Use links for navigation and buttons for actions, then write labels that make the result clear before someone clicks.',
    category: 'Accessibility',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '5 min read',
    takeaway: 'If the destination changes, use a link. If the current interface changes, use a button.',
    sections: [
      {
        heading: 'Match the element to the behavior',
        paragraphs: [
          'A link takes the reader to a resource with a URL. A button submits, opens, toggles, or changes something in the current experience. Native elements bring keyboard behavior, focus handling, semantics, and browser features for free.',
          'A clickable div has none of those guarantees. Rebuilding them correctly takes more work than using the element already designed for the job.',
        ],
        codeLanguage: 'html',
        code: `<a href="/blog/semantic-html-guide">Read the semantic HTML guide</a>
<button type="button" aria-expanded="false" aria-controls="filters">
  Show filters
</button>`,
      },
      {
        heading: 'Write labels around the outcome',
        paragraphs: [
          'Avoid repeated labels such as “Click here” and “Learn more.” Link text should make sense when read out of context. Buttons should name the action: “Publish page,” “Save draft,” or “Open comments.”',
        ],
      },
      {
        heading: 'Preserve familiar browser behavior',
        bullets: [
          'Let links open in the same tab unless there is a strong reason not to.',
          'Do not disable zoom or text selection around controls.',
          'Keep visible focus styles.',
          'Use type="button" for buttons that should not submit a form.',
          'Make the hit area comfortable on touch screens.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Links', href: `${htmlStandard}links.html` },
      { label: 'WHATWG: Button element', href: `${htmlStandard}form-elements.html#the-button-element` },
    ],
  },
  {
    slug: 'structured-data-html',
    title: 'How to Add Structured Data to an HTML Page',
    description:
      'Use JSON-LD to describe articles, organizations, products, and breadcrumbs without making claims the visible page cannot support.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'Structured data should mirror the visible page, not become a hidden marketing layer.',
    sections: [
      {
        heading: 'Choose a type that matches the page',
        paragraphs: [
          'Structured data gives machines explicit information about the content. Start with one schema type that describes the page accurately. An article page can use Article or BlogPosting; a company homepage can describe an Organization.',
          'Eligibility for a rich search result is not guaranteed. The practical goal is clean, consistent machine-readable context.',
        ],
        codeLanguage: 'html',
        code: `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  "headline": "How to Add Structured Data to an HTML Page",
  "datePublished": "2026-07-29",
  "author": { "@type": "Organization", "name": "HTML Docs" }
}
</script>`,
      },
      {
        heading: 'Keep it aligned with visible content',
        paragraphs: [
          'Do not add reviews, prices, FAQs, or authors that a reader cannot find on the page. Update dates only when the content meaningfully changes. Use the same canonical URL and organization name across metadata systems.',
        ],
      },
      {
        heading: 'Validate before publishing',
        bullets: [
          'Parse the JSON to catch syntax errors.',
          'Run the relevant rich-results or schema validator.',
          'Check generated output, not only the source template.',
          'Monitor search-console warnings after release.',
        ],
      },
    ],
    sources: [
      { label: 'Google Search: Structured data', href: `${googleSearchDocs}/structured-data/intro-structured-data` },
      { label: 'Schema.org', href: 'https://schema.org/' },
    ],
  },
  {
    slug: 'css-organization-for-html',
    title: 'How to Organize CSS Around Your HTML',
    description:
      'Keep selectors shallow, components readable, and design tokens explicit so a page remains easy to revise after launch.',
    category: 'Foundations',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'CSS stays maintainable when the markup exposes stable component boundaries.',
    sections: [
      {
        heading: 'Start with tokens and a small base',
        paragraphs: [
          'Define recurring colors, spacing, radii, and type choices once. Keep the base layer focused on document defaults. A token should represent a real design decision, not merely rename a single value.',
        ],
        codeLanguage: 'css',
        code: `:root {
  --paper: #fafaf7;
  --ink: #151513;
  --mark: #f0dc55;
  --space-3: 0.75rem;
  --radius: 0.5rem;
}

body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
}`,
      },
      {
        heading: 'Prefer component classes to clever selectors',
        paragraphs: [
          'A class such as .article-card describes a durable boundary. A selector that depends on the fifth div inside a particular section breaks as soon as the HTML changes. Keep specificity low and states explicit.',
        ],
        bullets: [
          'Use classes for components and variants.',
          'Avoid ids for styling.',
          'Keep nesting shallow.',
          'Co-locate responsive rules with the component when practical.',
          'Delete selectors when their markup disappears.',
        ],
      },
      {
        heading: 'Make editing safe',
        paragraphs: [
          'Imported or collaborative HTML changes over time. Styles that target semantic elements and stable classes survive region edits better than styles tied to exact child positions. Test the page with longer headings, empty states, and unexpected lists before calling the stylesheet finished.',
        ],
      },
    ],
    sources: [
      { label: 'web.dev: Learn CSS', href: `${webDev}learn/css/` },
      { label: 'W3C: CSS specifications', href: 'https://www.w3.org/Style/CSS/specs.en.html' },
    ],
  },
  {
    slug: 'html-dark-mode',
    title: 'How to Add Dark Mode Without Breaking Your HTML',
    description:
      'Respect system preferences, preserve contrast, and keep native controls and embedded content legible in both themes.',
    category: 'Foundations',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '6 min read',
    takeaway: 'Dark mode is a complete color system, not an inverted background.',
    sections: [
      {
        heading: 'Declare that both schemes are supported',
        paragraphs: [
          'The color-scheme property tells the browser which schemes your page can render. That helps native controls, scrollbars, and form fields match the surrounding interface.',
        ],
        codeLanguage: 'css',
        code: `:root {
  color-scheme: light dark;
  --surface: #fafaf7;
  --text: #151513;
}

@media (prefers-color-scheme: dark) {
  :root {
    --surface: #151513;
    --text: #e8e8e2;
  }
}`,
      },
      {
        heading: 'Design each role, not each hex value',
        paragraphs: [
          'Map colors to jobs such as surface, text, muted text, border, action, warning, and focus. Review the relationship between those roles in both modes. Pure white on pure black can feel harsher than a tuned near-white and near-black pair.',
        ],
      },
      {
        heading: 'Test the awkward parts',
        bullets: [
          'Form controls and validation states.',
          'Code blocks, charts, and screenshots.',
          'Logos with transparent backgrounds.',
          'Focus indicators and text selection.',
          'Printed output, which usually needs a light theme.',
        ],
        paragraphs: [
          'If you offer a manual switch, save the preference locally and apply it before the page becomes visible to avoid a theme flash. The system preference remains a sensible default for first-time visitors.',
        ],
      },
    ],
    sources: [
      { label: 'web.dev: Color schemes', href: `${webDev}articles/color-scheme` },
      { label: 'W3C: Media Queries Level 5', href: 'https://www.w3.org/TR/mediaqueries-5/' },
    ],
  },
  {
    slug: 'print-css-html',
    title: 'How to Make an HTML Page Print and Export Cleanly',
    description:
      'Add print styles that preserve the document hierarchy, avoid awkward page breaks, and remove interface-only controls.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'Printable HTML should feel like the same document adapted to paper, not a screenshot of the interface.',
    sections: [
      {
        heading: 'Decide what belongs on paper',
        paragraphs: [
          'Navigation, toolbars, floating actions, and comment composers usually do not belong in a printed document. Titles, dates, captions, source links, and status notes often do. Mark interface-only elements with a shared class instead of writing one-off selectors.',
        ],
        codeLanguage: 'css',
        code: `@media print {
  .screen-only,
  nav,
  [data-editor-toolbar] {
    display: none !important;
  }

  body {
    color: #111;
    background: #fff;
    font-size: 11pt;
  }

  h2, h3 { break-after: avoid; }
  table, figure, pre { break-inside: avoid; }
  a[href]::after { content: " (" attr(href) ")"; }
}`,
      },
      {
        heading: 'Control breaks without over-controlling them',
        paragraphs: [
          'Use break-inside and break-after as preferences, not guarantees. The browser still has to fit content onto physical pages. Avoid fixed-height containers and screen-sized layouts that clip when paginated.',
        ],
      },
      {
        heading: 'Preview real output',
        bullets: [
          'Check common paper sizes and margins.',
          'Test tables that span more than one page.',
          'Confirm backgrounds are not required for meaning.',
          'Verify links remain understandable in black and white.',
          'Export a PDF and inspect selectable text and page order.',
        ],
      },
    ],
    sources: [
      { label: 'W3C: CSS Paged Media', href: 'https://www.w3.org/TR/css-page-3/' },
      { label: 'WHATWG: Rendering', href: `${htmlStandard}rendering.html` },
    ],
  },
  {
    slug: 'sanitize-untrusted-html',
    title: 'How to Handle Untrusted HTML Safely',
    description:
      'Treat imported markup as code, define an allowlist, isolate rendering, and avoid trusting a sanitized string forever.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '9 min read',
    takeaway: 'HTML from a user, model, clipboard, or URL is untrusted until your application enforces a policy.',
    sections: [
      {
        heading: 'Start with a threat model',
        paragraphs: [
          'Untrusted HTML can contain scripts, event handlers, dangerous URLs, form submissions, embedded documents, and CSS that obscures the surrounding interface. The risk depends on where and how the markup is rendered.',
          'Escaping is correct when the goal is to display source code. Sanitization is required when the goal is to render a permitted subset of HTML.',
        ],
      },
      {
        heading: 'Use an allowlist and defense in depth',
        bullets: [
          'Allow only the elements and attributes the product needs.',
          'Remove inline event handlers and unsafe URL schemes.',
          'Sanitize on the server at the trust boundary.',
          'Apply a restrictive Content Security Policy.',
          'Use an iframe or Shadow DOM when isolation matches the use case.',
        ],
        paragraphs: [
          'A sanitizer is security infrastructure. Use a maintained library, keep it updated, and test known payload classes. Regular expressions are not an HTML parser.',
        ],
      },
      {
        heading: 'Revisit the policy when features change',
        paragraphs: [
          'A page sanitized under an older policy may become unsafe if the renderer later enables new attributes, custom elements, or URL handling. Store provenance when possible and re-sanitize when the trust boundary changes.',
          'HTML Docs separates imported shell structure from editable regions and renders in an isolated surface, but product-specific policies still need to decide which behaviors are allowed.',
        ],
      },
    ],
    sources: [
      { label: 'OWASP: Cross Site Scripting Prevention', href: 'https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html' },
      { label: 'W3C: Content Security Policy', href: 'https://www.w3.org/TR/CSP3/' },
    ],
  },
  {
    slug: 'contenteditable-best-practices',
    title: 'How to Use contenteditable Without Losing Control',
    description:
      'Define an editing model, preserve selection, normalize pasted markup, and separate transient DOM state from saved content.',
    category: 'Collaboration',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '9 min read',
    takeaway: 'contenteditable gives you browser editing behavior, not a complete editor architecture.',
    sections: [
      {
        heading: 'Choose the unit of editing',
        paragraphs: [
          'Making an entire application surface editable creates ambiguous boundaries. A region-based model gives each paragraph, heading, list item, or table cell an identity that can be saved, commented on, and synchronized independently.',
          'Keep controls, drag handles, and annotations outside the editable subtree when possible. That prevents the browser from treating interface chrome as document content.',
        ],
      },
      {
        heading: 'Treat paste as an import',
        paragraphs: [
          'Clipboard HTML often carries inline styles, office-specific attributes, nested spans, and unsupported elements. Parse it, keep the structures your editor supports, and normalize the rest to a predictable schema.',
        ],
        codeLanguage: 'html',
        code: `<p
  contenteditable="true"
  data-region-key="region-intro"
  aria-label="Editable introduction"
>
  Start writing…
</p>`,
      },
      {
        heading: 'Separate local editing from remote updates',
        bullets: [
          'Do not replace the active DOM node on every keystroke.',
          'Preserve the selection when applying safe remote patches.',
          'Debounce persistence, but make sync state visible.',
          'Resolve conflicts at the smallest stable region.',
          'Store document versions before destructive transformations.',
        ],
        paragraphs: [
          'The browser selection belongs to the live DOM. Your persisted model belongs to the application. Treating those as separate layers prevents many cursor jumps and lost-edit bugs.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: The contenteditable attribute', href: `${htmlStandard}interaction.html#contenteditable` },
      { label: 'W3C: Input Events Level 2', href: 'https://www.w3.org/TR/input-events-2/' },
    ],
  },
  {
    slug: 'shadow-dom-html-isolation',
    title: 'How Shadow DOM Keeps Imported HTML Isolated',
    description:
      'Understand style boundaries, event behavior, focus, and the tradeoffs of rendering third-party HTML inside a shadow root.',
    category: 'Collaboration',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    takeaway: 'Shadow DOM is a style and DOM boundary, not a complete security boundary.',
    sections: [
      {
        heading: 'Use the boundary for predictable rendering',
        paragraphs: [
          'A shadow root prevents most page styles from leaking into an imported document and prevents imported selectors from casually restyling the host interface. That makes arbitrary HTML more predictable inside an editor.',
          'The host can inject a controlled stylesheet and then place the imported shell inside the root. CSS custom properties can intentionally cross the boundary when theming is required.',
        ],
        codeLanguage: 'js',
        code: `const host = document.querySelector('[data-document-host]')
const root = host.attachShadow({ mode: 'open' })

const style = document.createElement('style')
style.textContent = ':host { display: block } img { max-width: 100% }'
root.append(style, documentFragment)`,
      },
      {
        heading: 'Plan for focus and events',
        paragraphs: [
          'Events can cross the shadow boundary with a retargeted event target. Focus, selection, and query logic need explicit handling because document-wide utilities may not see inside the root.',
        ],
      },
      {
        heading: 'Know what Shadow DOM does not solve',
        bullets: [
          'It does not sanitize scripts or dangerous URLs.',
          'It does not prevent network requests.',
          'It does not replace a Content Security Policy.',
          'It does not automatically make custom controls accessible.',
          'Closed mode is not a strong security guarantee.',
        ],
      },
    ],
    sources: [
      { label: 'DOM Standard: Shadow trees', href: 'https://dom.spec.whatwg.org/#shadow-trees' },
      { label: 'W3C: CSS Scoping', href: 'https://www.w3.org/TR/css-scoping-1/#shadow-dom' },
    ],
  },
  {
    slug: 'review-ai-generated-html',
    title: 'How to Review AI-Generated HTML Before You Publish',
    description:
      'Check structure, claims, accessibility, responsiveness, safety, and metadata with a repeatable human review pass.',
    category: 'Collaboration',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    featured: true,
    takeaway: 'Treat AI-generated HTML as a capable first draft that still needs product judgment.',
    sections: [
      {
        heading: 'Review the content before the code',
        paragraphs: [
          'Confirm that the page answers the intended question, uses the right audience language, and does not invent evidence. Verify names, dates, links, numbers, and customer claims against their sources.',
          'Read only the heading outline, then only the calls to action. Those two passes quickly reveal whether the page has a coherent argument and a clear next step.',
        ],
      },
      {
        heading: 'Inspect the rendered behavior',
        bullets: [
          'Navigate the whole page with a keyboard.',
          'Resize from a narrow phone to a wide desktop.',
          'Submit forms with valid and invalid values.',
          'Open links and verify destinations.',
          'Disable CSS and confirm the reading order still works.',
          'Check motion with reduced-motion preferences.',
        ],
      },
      {
        heading: 'Review the source as a system',
        paragraphs: [
          'Look for duplicated ids, generic divs where native controls belong, inaccessible labels, oversized assets, hidden content, unsafe inline scripts, and metadata copied from another page.',
          'Publish the draft to a reviewable link, anchor comments to the exact sections that need work, and ask the agent to revise the same artifact. That preserves context better than sending screenshots and scattered chat messages.',
        ],
      },
    ],
    sources: [
      { label: 'W3C WAI: Easy checks', href: 'https://www.w3.org/WAI/test-evaluate/preliminary/' },
      { label: 'WHATWG: HTML conformance', href: `${htmlStandard}conformance-checkers.html` },
    ],
  },
  {
    slug: 'html-client-handoff',
    title: 'How to Hand Off an HTML Deliverable to a Client',
    description:
      'Package the page, explain what is editable, collect precise feedback, and keep one current version through approval.',
    category: 'Collaboration',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'A good handoff makes the artifact, decision, owner, and next step obvious.',
    sections: [
      {
        heading: 'Send a review experience, not a file dump',
        paragraphs: [
          'The client should open one link and immediately understand what they are reviewing. Include a short status note, the decision needed, and the date by which feedback is useful.',
          'If the page is interactive, preserve that behavior. A screenshot may be convenient, but it removes responsive states, hover details, selectable text, and the actual reading experience.',
        ],
      },
      {
        heading: 'Define the feedback contract',
        bullets: [
          'Ask reviewers to comment on the exact section.',
          'Separate factual corrections from preferences.',
          'Name one person who resolves conflicting feedback.',
          'State what is in scope for the current round.',
          'Keep approval on a named version.',
        ],
      },
      {
        heading: 'Close the loop on the same artifact',
        paragraphs: [
          'Apply revisions to the existing link, record a new version, and answer or resolve each comment. A short change summary lets reviewers focus on what moved instead of rereading the entire page.',
          'HTML Docs is built around this loop: publish the HTML, collect anchored comments, revise with a human or agent, and preserve the history behind the current page.',
        ],
      },
    ],
    sources: [
      { label: 'W3C WAI: Involving users in evaluation', href: 'https://www.w3.org/WAI/test-evaluate/involving-users/' },
      { label: 'HTML Docs: Agent workflow', href: 'https://www.html-docs.com/agents' },
    ],
  },
  {
    slug: 'html-landing-page',
    title: 'How to Build a Focused Landing Page in HTML',
    description:
      'Create a fast, accessible page with one audience, one promise, and one primary action.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    takeaway: 'A landing page works when every section helps the same reader make the same decision.',
    sections: [
      {
        heading: 'Write the argument before the layout',
        paragraphs: [
          'Name the audience, their current problem, the desired outcome, the mechanism, and the proof you can support. The headline should communicate the most important outcome without forcing the reader to decode a slogan.',
          'Choose one primary action. Secondary links can answer objections, but they should not compete visually with the main path.',
        ],
      },
      {
        heading: 'Use a simple page sequence',
        bullets: [
          'Outcome-led headline and specific supporting copy.',
          'Primary action with a clear result.',
          'Proof from real customers, examples, or product behavior.',
          'Three to five benefits tied to actual problems.',
          'A short explanation of how the product works.',
          'Objection handling and a final action.',
        ],
      },
      {
        heading: 'Keep the HTML lightweight',
        codeLanguage: 'html',
        code: `<main>
  <section aria-labelledby="hero-title">
    <p>Collaborative review for AI-generated HTML</p>
    <h1 id="hero-title">Turn an HTML draft into a link your team can improve</h1>
    <p>Publish, comment, revise, and keep one current version.</p>
    <a href="/create">Publish your first page</a>
  </section>
</main>`,
        paragraphs: [
          'Use real text and native elements before adding visual effects. Optimize the first viewport, keep form fields minimal, and test the page with the marketing promise removed from the images.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Sections', href: `${htmlStandard}sections.html` },
      { label: 'W3C WAI: Page structure', href: `${waiTutorials}page-structure/` },
    ],
  },
  {
    slug: 'html-dashboard-accessibility',
    title: 'How to Make an HTML Dashboard Understandable',
    description:
      'Give charts, filters, statuses, and data tables a clear reading order and useful text equivalents.',
    category: 'Accessibility',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '8 min read',
    takeaway: 'A dashboard should still communicate the decision when its visualizations are unavailable.',
    sections: [
      {
        heading: 'Lead with the decision, not the decoration',
        paragraphs: [
          'Start with the question the dashboard answers. Put the key status or trend in text near the top, then use charts to add shape and comparison. Readers should not have to inspect every mark to understand the main change.',
        ],
      },
      {
        heading: 'Make controls and updates explicit',
        bullets: [
          'Label every filter and show the active selection.',
          'Announce important asynchronous updates appropriately.',
          'Keep keyboard focus stable when data refreshes.',
          'Use more than color for positive, negative, and warning states.',
          'Provide a table or summary for chart values.',
        ],
      },
      {
        heading: 'Use HTML for the structure around the chart',
        paragraphs: [
          'A figure and figcaption can frame a visualization. A nearby paragraph can state the takeaway. A data table can provide exact values. The visualization itself may use canvas or SVG, but the surrounding HTML carries the narrative and navigation.',
        ],
        codeLanguage: 'html',
        code: `<figure aria-labelledby="revenue-caption">
  <div role="img" aria-label="Revenue rose from 82 to 104 thousand dollars from April to June">
    <!-- chart -->
  </div>
  <figcaption id="revenue-caption">
    Revenue increased each month in the second quarter.
  </figcaption>
</figure>`,
      },
    ],
    sources: [
      { label: 'W3C WAI: Images tutorial', href: `${waiTutorials}images/` },
      { label: 'W3C: WCAG 2.2', href: 'https://www.w3.org/TR/WCAG22/' },
    ],
  },
  {
    slug: 'progressive-enhancement-html',
    title: 'How to Use Progressive Enhancement in HTML',
    description:
      'Ship a useful document first, then add styling and interaction without making the core task depend on them.',
    category: 'Foundations',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'The baseline experience should complete the core task with the fewest assumptions.',
    sections: [
      {
        heading: 'Begin with a working HTML path',
        paragraphs: [
          'A form can submit to a server route before JavaScript adds inline validation. Navigation can use links before a client router makes transitions faster. Disclosure content can use details and summary before a custom accordion is considered.',
        ],
        codeLanguage: 'html',
        code: `<form action="/search" method="get">
  <label for="query">Search guides</label>
  <input id="query" name="q" type="search">
  <button type="submit">Search</button>
</form>`,
      },
      {
        heading: 'Enhance from capability, not device guesses',
        paragraphs: [
          'Feature detection asks whether the browser supports the capability you need. It is more robust than guessing from a user-agent string. CSS supports queries and small JavaScript checks can activate optional behavior.',
        ],
      },
      {
        heading: 'Keep failure graceful',
        bullets: [
          'Links still navigate if a script fails.',
          'Forms preserve values after a server error.',
          'Content remains readable before fonts load.',
          'Motion is optional and respects user preferences.',
          'Offline or slow states explain what is happening.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: Forms', href: `${htmlStandard}forms.html` },
      { label: 'W3C: CSS Conditional Rules', href: 'https://www.w3.org/TR/css-conditional-3/' },
    ],
  },
  {
    slug: 'html-validation-testing',
    title: 'How to Validate and Test HTML Before Release',
    description:
      'Combine conformance checks, keyboard testing, responsive review, performance measurement, and content verification.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'Validation catches markup errors; testing catches experience errors.',
    sections: [
      {
        heading: 'Run an HTML conformance check',
        paragraphs: [
          'A validator can catch duplicate ids, invalid nesting, missing required attributes, and obsolete markup. Fix errors first, then review warnings in context. A valid page can still be inaccessible or confusing, but invalid structure makes every later check harder.',
        ],
      },
      {
        heading: 'Test the human paths',
        bullets: [
          'Read the page at 200 percent zoom.',
          'Navigate with Tab, Shift+Tab, Enter, Space, and Escape.',
          'Use a screen reader for the main route and form.',
          'Test the smallest supported viewport.',
          'Check loading, empty, error, and success states.',
          'Verify every factual claim and destination.',
        ],
      },
      {
        heading: 'Keep a release checklist close to the artifact',
        paragraphs: [
          'Record what was tested, by whom, and against which version. When a comment reveals a problem, add the missing check to the template so the next page benefits.',
          'Automated tools are valuable for repeatable regressions. Human review remains essential for reading order, clarity, visual hierarchy, and whether the page fulfills its purpose.',
        ],
      },
    ],
    sources: [
      { label: 'W3C: Nu HTML Checker', href: 'https://validator.w3.org/nu/' },
      { label: 'W3C WAI: Evaluating accessibility', href: 'https://www.w3.org/WAI/test-evaluate/' },
    ],
  },
  {
    slug: 'portable-self-contained-html',
    title: 'How to Create Portable, Self-Contained HTML',
    description:
      'Bundle the right assets, avoid fragile dependencies, and keep a standalone page understandable when it moves.',
    category: 'Publishing',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'Portable HTML minimizes assumptions about the server, path, and tool that will open it next.',
    sections: [
      {
        heading: 'Decide what portable means',
        paragraphs: [
          'A single-file artifact can be convenient for reports, prototypes, and review drafts. A production site usually benefits from separately cached assets. Choose the boundary based on how the page will be shared and updated.',
          'Document every external dependency. Relative asset paths, protected font files, and expiring image URLs are common reasons an exported page stops working.',
        ],
      },
      {
        heading: 'Keep dependencies deliberate',
        bullets: [
          'Use system fonts when brand fonts are not essential.',
          'Embed small critical assets and link larger reusable assets.',
          'Avoid scripts that require a specific host unless documented.',
          'Include print styles for document-like artifacts.',
          'Preserve source links and update dates inside the page.',
        ],
      },
      {
        heading: 'Test outside the authoring environment',
        paragraphs: [
          'Open the file from a clean folder, then serve it from a simple local server. Disconnect from the network to see which parts fail. Finally, import it into the delivery or review system that will hold the canonical copy.',
          'HTML Docs can host the resulting artifact as a durable link while keeping the imported regions editable and reviewable.',
        ],
      },
    ],
    sources: [
      { label: 'WHATWG: HTML syntax', href: `${htmlStandard}syntax.html` },
      { label: 'WHATWG: Links', href: `${htmlStandard}links.html` },
    ],
  },
  {
    slug: 'html-collaborative-review-workflow',
    title: 'How to Run a Collaborative Review on an HTML Page',
    description:
      'Set a review goal, collect anchored comments, resolve conflicts, and publish a clear final version.',
    category: 'Collaboration',
    publishedAt: '2026-07-29',
    updatedAt: '2026-07-29',
    readingTime: '7 min read',
    takeaway: 'A review should reduce uncertainty, not simply increase the number of comments.',
    sections: [
      {
        heading: 'Frame the review before sharing',
        paragraphs: [
          'Tell reviewers what stage the page is in and what kind of feedback is useful. A content review, visual polish pass, accessibility audit, and final approval are different jobs. Combining them creates contradictory comments.',
        ],
      },
      {
        heading: 'Keep feedback attached to the work',
        bullets: [
          'Comment on the exact paragraph, component, or table cell.',
          'Describe the reader problem before proposing a solution.',
          'Use threads for clarification instead of duplicating comments.',
          'Assign an owner when a change requires a decision.',
          'Resolve only after the revision is visible.',
        ],
      },
      {
        heading: 'Publish revisions in visible rounds',
        paragraphs: [
          'Summarize what changed and preserve a version before each major round. Reviewers can then compare the current page with the prior decision point without hunting through attachments.',
          'When an agent is doing the revision, feed it the anchored comments and the current HTML together. The context is more precise than a prose summary written after the fact.',
        ],
      },
    ],
    sources: [
      { label: 'HTML Docs: Create', href: 'https://www.html-docs.com/create' },
      { label: 'W3C WAI: Review process', href: 'https://www.w3.org/WAI/test-evaluate/' },
    ],
  },
]

export const BLOG_CATEGORIES = [
  'All',
  'Foundations',
  'Accessibility',
  'Performance',
  'Publishing',
  'Collaboration',
] as const

export function getBlogArticle(slug: string): BlogArticle | undefined {
  return BLOG_ARTICLES.find((article) => article.slug === slug)
}

export function getRelatedArticles(article: BlogArticle, limit = 3): BlogArticle[] {
  const sameCategory = BLOG_ARTICLES.filter(
    (candidate) => candidate.slug !== article.slug && candidate.category === article.category,
  )
  const otherArticles = BLOG_ARTICLES.filter(
    (candidate) => candidate.slug !== article.slug && candidate.category !== article.category,
  )
  return [...sameCategory, ...otherArticles].slice(0, limit)
}
