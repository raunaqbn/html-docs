/** PostgREST caps each response at 1,000 rows. Order by a unique tie-breaker
 * and construct a fresh query for each page (builders are mutable). */
export async function readPages<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + 999)
    if (error) throw error
    if (!data) throw new Error('Database returned no page.')
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

/** Limit concurrent requests without changing manifest/result order. */
export async function mapBounded<T, R>(
  items: T[], limit: number, work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }))
  return results
}

/** Keep PostgREST IN filters of UUIDs well below the 8KB URL limit. */
export function idBatches(ids: string[]): string[][] {
  const batches = []
  for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100))
  return batches
}
