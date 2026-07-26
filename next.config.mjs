/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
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
  // PDF imports POST the raw file to the importPdfDocument server action.
  // The default server-action body limit is 1MB — far too small for a PDF.
  serverActions: {
    bodySizeLimit: '25mb',
  },
  experimental: {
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
