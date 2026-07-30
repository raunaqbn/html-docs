import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'
import { isAdmin } from '@/lib/auth/admin'

/**
 * Presentation mode — serves a document as a standalone HTML page with no
 * editor chrome and no shadow DOM. The rendered HTML is the same one the
 * Export button produces, so Tailwind / Alpine / etc. work natively because
 * we're back in a real document context (`:root` is the actual <html>).
 *
 * Visibility rules mirror the share viewer at /d/[id]:
 *   • owner viewing their own doc → allowed
 *   • visibility='public' → anyone allowed
 *   • visibility='unlisted' + matching ?token=… → allowed
 *   • caller is in the admin allowlist (ADMIN_USER_EMAILS / ADMIN_USER_IDS)
 *     → allowed for any doc
 *   • everything else → 404 (private docs do not exist for non-owners)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const url = new URL(request.url)
  const token = url.searchParams.get('token')

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Use the admin client for the doc lookup so RLS / partial visibility
  // policies can't 404 us before we've even checked the admin allowlist.
  // The user-scoped read is preserved for non-admin paths via the same row.
  const admin = createAdminClient()
  const { data: doc, error } = await admin
    .from('documents')
    .select('id, owner_id, visibility, share_token')
    .eq('id', id)
    .single()

  if (error || !doc) {
    return new Response(errorPage('Document not found', 'This document doesn\'t exist or may have been deleted.'), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      status: 404,
    })
  }

  const isOwner = !!user?.id && doc.owner_id === user.id
  const isPublic = doc.visibility === 'public'
  // Unlisted docs are reachable with the matching ?token=… — or with no
  // token at all when the doc never got one. This mirrors /d/[id],
  // which only enforces the token when share_token is set; without this
  // the presentation overlay 403s on a doc the share viewer happily
  // shows.
  const isUnlistedAllowed =
    doc.visibility === 'unlisted' &&
    (!doc.share_token || token === doc.share_token)
  const isAdminViewer = isAdmin(user)

  if (!isOwner && !isPublic && !isUnlistedAllowed && !isAdminViewer) {
    if (!user) {
      const returnTo = `/p/${id}${token ? `?token=${token}` : ''}`
      return new Response(
        errorPage('Sign in required', 'You need to sign in to view this document.', returnTo),
        { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 403 },
      )
    }
    return new Response(
      errorPage('Access denied', 'You don\'t have permission to view this document.'),
      { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 403 },
    )
  }

  const html = await getRenderedHtml(id)
  if (!html) {
    return new Response(
      errorPage('Document not found', 'This document appears to be empty or could not be loaded.'),
      { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 404 },
    )
  }

  // ?print=1 turns this into a print-to-PDF helper page: inject CSS that
  // forces backgrounds/colors to print (browsers strip them by default) and
  // tighten the @page margins, then auto-trigger the print dialog. The user
  // gets the browser's "Save as PDF" destination in one click without having
  // to remember Cmd/Ctrl+P + check "Background graphics".
  const isPrint = url.searchParams.get('print') === '1'
  const responseHtml = isPrint ? withPrintHelpers(html) : html

  return new Response(responseHtml, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Don't cache — the doc may have just been edited a moment ago.
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  })
}

/**
 * Render a styled error/sign-in page instead of bare "Not found" text.
 * If `signInReturnTo` is provided, shows a "Sign in" link that redirects
 * back here after auth.
 */
function errorPage(title: string, message: string, signInReturnTo?: string): string {
  const signInLink = signInReturnTo
    ? `<a href="/auth/login?redirect=${encodeURIComponent(signInReturnTo)}" style="display:inline-block;margin-top:1.5rem;padding:0.6rem 1.5rem;background:#c96442;color:#fff;border-radius:0.5rem;text-decoration:none;font-size:0.875rem;font-weight:500">Sign in</a>`
    : ''
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — HTML Docs</title></head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;background:#faf9f5;color:#1a1915">
<header style="border-bottom:1px solid rgba(26,25,21,0.10)">
  <div style="max-width:72rem;margin:0 auto;padding:1rem 2rem;display:flex;align-items:center;gap:0.5rem">
    <a href="/" style="display:flex;align-items:center;gap:0.5rem;text-decoration:none;color:#1a1915">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#c96442" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
      <span style="font-weight:600;font-size:0.95rem">HTML Docs</span>
    </a>
  </div>
</header>
<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:2rem">
  <div style="text-align:center">
    <h1 style="font-size:1.5rem;font-weight:600;margin:0 0 0.5rem">${title}</h1>
    <p style="color:#7a7770;font-size:0.95rem;margin:0">${message}</p>
    ${signInLink}
    <div style="margin-top:1.5rem"><a href="/" style="color:#c96442;font-size:0.875rem;text-decoration:none">Back to home</a></div>
  </div>
</div>
</body></html>`
}

function withPrintHelpers(html: string): string {
  const printStyle = `
<style>
  @media print {
    @page { size: auto; margin: 0.4in; }
    html, body {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    /* Avoid splitting common block elements awkwardly across page breaks */
    h1, h2, h3, table, figure, pre, blockquote {
      break-inside: avoid;
    }
    h1, h2, h3, h4 {
      break-after: avoid-page;
    }
  }
</style>
<script>
  // Wait one tick after load so async CSS / fonts settle before the dialog.
  window.addEventListener('load', function () {
    setTimeout(function () { window.print(); }, 200);
  });
<\/script>
`
  // Inject before </head> if present, otherwise prepend. Both work since the
  // browser tolerates <style>/<script> almost anywhere.
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${printStyle}</head>`)
  }
  return printStyle + html
}
