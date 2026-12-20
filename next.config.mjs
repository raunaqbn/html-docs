// Public variables are inlined at build time. Fail before bundling a server key.
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
if (publicKey && (publicKey.startsWith('sb_secret_') ||
  publicKey === process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())) {
  throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY requires a Supabase publishable or anon key.')
}

const chromiumTraceAssets = [
  // pnpm keeps the real package behind a symlink. Vercel's file tracer does
  // not follow that symlink for the large Brotli assets. Include only the
  // store path Chromium resolves at runtime so the binary is not packaged
  // twice and pushed over Vercel's function-size ceiling.
  './node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/bin/**',
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value:
              'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
          },
        ],
      },
      {
        source: '/showcase/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value:
              'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
          },
        ],
      },
      {
        source: '/:icon(icon.svg|apple-icon.png|icon-dark-32x32.png|icon-light-32x32.png)',
        headers: [
          {
            key: 'Cache-Control',
            value:
              'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "base-uri 'self'; frame-ancestors 'self'; form-action 'self'; object-src 'none'",
          },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
          {
            key: 'Permissions-Policy',
            value:
              'browsing-topics=(), camera=(), geolocation=(), microphone=(self), payment=(), usb=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      // Keep share codes and document query strings out of referrer headers.
      {
        source: '/:kind(d|s|v)/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ]
  },
  // The shared editing engine ships as TypeScript source from the
  // workspace package; Next must transpile it like app code.
  transpilePackages: [
    '@html-docs/editor',
    '@html-docs/html-video',
    // The structured schema is built by Tiptap while this bridge converts it
    // to Yjs. Keep both sides in the same server bundle so ProseMirror's
    // instanceof checks see one prosemirror-model module instance.
    'y-prosemirror',
  ],
  images: {
    unoptimized: true,
  },
  // `@sparticuz/chromium` is externalized below, so Next's tracer sees its
  // launcher code but not the compressed serverless binary. Include the bin
  // assets only in routes that launch Chromium; without them SPA imports,
  // screenshots, thumbnails, and PDFs silently lose their browser fallback.
  outputFileTracingIncludes: {
    '/api/v1/docs': chromiumTraceAssets,
    '/api/v1/docs/\\[id\\]': chromiumTraceAssets,
    '/api/v1/docs/\\[id\\]/pdf': chromiumTraceAssets,
    '/api/og/\\[id\\]': chromiumTraceAssets,
    '/api/og/site/\\[slug\\]': chromiumTraceAssets,
    '/api/thumbnail/\\[id\\]': chromiumTraceAssets,
  },
  experimental: {
    // Imported HTML travels to importDocument as a server-action argument, so
    // this is the effective ceiling on a single document. Keep it in sync with
    // MAX_HTML_IMPORT_BYTES in lib/bulk-import.ts, which rejects oversized
    // files in the browser with a readable message instead of letting the
    // request die at the edge. Bulk import issues one call per file, so each
    // document gets the full budget rather than sharing it.
    serverActions: {
      bodySizeLimit: '35mb',
    },
  },
  // Tailwind v4's PostCSS plugin pulls in `@tailwindcss/oxide` and
  // `lightningcss`, both of which ship native Rust binaries. Turbopack can't
  // bundle native `.node` files into ESM chunks, so leave them external and
  // let Node's runtime `require` resolve them on the server.
  serverExternalPackages: [
    '@tailwindcss/postcss',
    '@tailwindcss/node',
    '@tailwindcss/oxide',
    'lightningcss',
    // @napi-rs/canvas ships prebuilt native binaries for server-side canvas
    // rendering (used by the PDF vision pipeline to render pages as PNGs).
    '@napi-rs/canvas',
    // Puppeteer + Chromium for server-side PDF generation. These ship
    // native binaries that can't be bundled by webpack/turbopack.
    'puppeteer-core',
    '@sparticuz/chromium',
    'ffmpeg-static',
    // Y.Doc instances cross the Supabase-backed bridge boundary, so keep Yjs
    // on one Node resolution path. Do not externalize y-prosemirror: doing so
    // gives it a second prosemirror-model instance beside bundled Tiptap.
    'yjs',
  ],
}

export default nextConfig
