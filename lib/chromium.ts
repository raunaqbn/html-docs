/**
 * Shared headless-Chromium launcher.
 *
 * Both the PDF export (`lib/pdf/render-pdf.ts`), the OG screenshot
 * (`lib/og/render-og-screenshot.ts`), and the SPA snapshot
 * (`lib/spa-snapshot.ts`) launch Chromium the same way: prefer the
 * Lambda-compatible `@sparticuz/chromium` binary (which fits inside
 * Vercel's serverless function size limit), and fall back to a locally
 * installed system Chrome for dev. This module is that one launch path.
 *
 * Server-only: imports puppeteer-core / @sparticuz/chromium lazily so the
 * module is never pulled into a client bundle.
 */

import type { Browser } from 'puppeteer-core'

/**
 * Resolve the Chromium binary + launch args for this environment.
 * Production (Vercel) uses @sparticuz/chromium; locally, system Chrome.
 */
export async function resolveChromium(): Promise<{
  executablePath: string
  args: string[]
  headless: boolean | 'shell'
}> {
  const isServerless =
    Boolean(process.env.VERCEL) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.AWS_EXECUTION_ENV)

  if (isServerless) {
    // Production (Vercel/Lambda): use the packaged Linux binary.
    const chromium = await import('@sparticuz/chromium')
    return {
      executablePath: await chromium.default.executablePath(),
      // The package's optimized args for serverless — includes
      // --no-zygote, --disable-extensions, GPU flags, etc.
      args: chromium.default.args,
      // Current @sparticuz/chromium builds ship headless_shell and no longer
      // expose the old `.headless` property.
      headless: 'shell',
    }
  }

  // Local dev: never attempt to execute @sparticuz's Linux binary on macOS
  // or Windows (that produces spawn ENOEXEC before the fallback can run).
  const paths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ]
  const { existsSync } = await import('fs')
  const found = paths.find((path) => existsSync(path))
  if (!found) {
    throw new Error(
      'No Chrome/Chromium binary found. Install Google Chrome or run in the configured serverless environment.',
    )
  }
  return {
    executablePath: found,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--single-process',
    ],
    headless: true,
  }
}

/**
 * Launch a headless Chromium browser using the resolved binary + args.
 * Callers own the returned Browser and MUST close it in a `finally` block.
 */
export async function launchBrowser(): Promise<Browser> {
  const puppeteer = await import('puppeteer-core')
  const { executablePath, args, headless } = await resolveChromium()
  return puppeteer.default.launch({ args, executablePath, headless })
}

/**
 * True when Chrome can't run in this environment (e.g. a sandboxed macOS
 * session where headless Chrome dies registering its Mach service with
 * "MachPortRendezvousServer ... Permission denied (1100)"). No flag fixes
 * this — the caller should abandon Chrome and fall down the cascade rather
 * than retry.
 */
export function isChromeEnvBlocked(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return (
    /MachPortRendezvous/i.test(msg) ||
    /Permission denied \(1100\)/i.test(msg) ||
    /Failed to launch the browser process/i.test(msg) ||
    /No Chrome\/Chromium binary found/i.test(msg)
  )
}
