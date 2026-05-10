/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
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
  ],
}

export default nextConfig
