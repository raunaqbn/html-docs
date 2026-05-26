/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // PDF imports POST the raw file to the importPdfDocument server action.
  // The default server-action body limit is 1MB — far too small for a PDF.
  serverActions: {
    bodySizeLimit: '25mb',
  },
  experimental: {
    // pdfjs-dist internally does `import('./pdf.worker.mjs')` at runtime.
    // Vercel's file tracer doesn't follow this relative dynamic import,
    // so the worker file is missing from the deployment. Force-include it.
    outputFileTracingIncludes: {
      '/**': ['./node_modules/pdfjs-dist/**/*'],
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
    // pdfjs-dist ships its own ESM build plus a worker file. Keep it external
    // so the bundler doesn't try to chase the worker chunk — the PDF import
    // runs it worker-less on the server (see lib/pdf/extract.ts).
    'pdfjs-dist',
    // @napi-rs/canvas ships prebuilt native binaries for server-side canvas
    // rendering (used by the PDF vision pipeline to render pages as PNGs).
    '@napi-rs/canvas',
  ],
}

export default nextConfig
