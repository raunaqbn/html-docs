/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  // The shared editing engine ships as TypeScript source from the
  // workspace package; Next must transpile it like app code.
  transpilePackages: ['@html-docs/editor', '@html-docs/html-video'],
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
    // Keep the server-side Yjs bridge on one Node resolution path. Bundling
    // it separately from Liveblocks' client Yjs copy triggers Yjs duplicate-
    // constructor warnings and can break instanceof checks.
    '@liveblocks/node-prosemirror',
    'yjs',
    'y-prosemirror',
  ],
}

export default nextConfig
