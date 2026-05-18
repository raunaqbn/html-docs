/**
 * Schema-resilient INSERT for the API-path admin helpers.
 *
 * PostgREST rejects an INSERT that names a column the table doesn't have
 * (error code PGRST204 — the message names the missing column). That can
 * happen when application code ships ahead of a database migration. The
 * session-path comment action already degrades for this; this helper is
 * the shared equivalent for the API-path ops.
 *
 * Given a set of columns marked OPTIONAL, an insert that fails because
 * one of them is missing is retried with that column dropped — so a
 * lagging migration degrades the feature (e.g. a comment posts without
 * its agent badge) instead of failing the whole write. An error about a
 * non-optional column is returned unchanged.
 *
 * A plain module — no auth, no app state.
 */

type Client = { from: (table: string) => any }

export interface InsertWithFallbackResult<T> {
  data: T | null
  error: unknown
  /** Optional columns that had to be dropped for the insert to succeed. */
  droppedColumns: string[]
}

/**
 * Insert one row, dropping any optional column the deployed schema is
 * missing. Returns the inserted row (selected via `select`, default `*`).
 */
export async function insertRowWithFallback<T = unknown>(
  client: Client,
  table: string,
  row: Record<string, unknown>,
  optionalColumns: string[],
  select = '*',
): Promise<InsertWithFallbackResult<T>> {
  const working: Record<string, unknown> = { ...row }
  const droppedColumns: string[] = []

  // Bounded by the number of optional columns — each pass drops one.
  for (let attempt = 0; attempt <= optionalColumns.length; attempt++) {
    const { data, error } = await client
      .from(table)
      .insert(working)
      .select(select)
      .single()

    if (!error) return { data: data as T, error: null, droppedColumns }

    const message = String((error as { message?: string })?.message || '')
    const culprit = optionalColumns.find(
      (col) => col in working && new RegExp(`\\b${col}\\b`).test(message),
    )
    if (!culprit) return { data: null, error, droppedColumns }

    delete working[culprit]
    droppedColumns.push(culprit)
  }

  return {
    data: null,
    error: new Error(`Insert into ${table} failed after dropping optional columns.`),
    droppedColumns,
  }
}
