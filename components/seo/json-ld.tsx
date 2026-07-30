type JsonLdValue = Record<string, unknown> | Array<Record<string, unknown>>

/**
 * Render trusted, server-authored schema without allowing a `<` in the JSON
 * payload to terminate the script element.
 */
export function JsonLd({ data }: { data: JsonLdValue }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}
