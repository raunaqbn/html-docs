import { createClient } from '@/lib/supabase/server'
import { getRenderedHtml } from '@/lib/actions/documents'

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

  const { data: doc, error } = await supabase
    .from('documents')
    .select('id, owner_id, visibility, share_token')
    .eq('id', id)
    .single()

  if (error || !doc) {
    return new Response('Not found', { status: 404 })
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const isOwner = !!user?.id && doc.owner_id === user.id
  const isPublic = doc.visibility === 'public'
  const isUnlistedWithToken =
    doc.visibility === 'unlisted' && !!token && token === doc.share_token

  if (!isOwner && !isPublic && !isUnlistedWithToken) {
    return new Response('Not found', { status: 404 })
  }

  const html = await getRenderedHtml(id)
  if (!html) {
    return new Response('Not found', { status: 404 })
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
    },
  })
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
