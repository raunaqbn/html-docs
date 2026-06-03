/**
 * Shared contract for every database adapter implementation.
 *
 * Both impl/public (Supabase Postgres via @supabase/*) and the future
 * impl/meta (XDB MySQL via @nest/drizzle-xdb) must satisfy these
 * interfaces. Call sites in lib/actions/* depend only on these shapes.
 *
 * Conventions:
 *   - Methods THROW on database errors. Callers wrap in try/catch and
 *     map to their action-layer Result shape ({ ok, error }).
 *   - Auth identity is passed in as arguments (e.g. `userId`), never
 *     read implicitly. Auth lives in `lib/auth/`, not here.
 *   - Methods that don't find a row return null / '' / etc. (per the
 *     individual signature) — not an error. Errors mean the DB blew up.
 *
 * Growth plan: add interfaces table-by-table as we migrate
 * lib/actions/* files. The full surface ends up covering all 21 tables
 * documented in scripts/sql/.
 */

export interface DocumentsOps {
  /** Fetch the `knowledge` field on a document. Returns '' if row missing. */
  getKnowledge(documentId: string): Promise<string>
  /** Fetch the `owner_id` field on a document. Returns null if row missing. */
  getOwnerId(documentId: string): Promise<string | null>
  /**
   * Update the `knowledge` field on a document. Trims input and stores
   * NULL when the trimmed value is empty. Idempotent.
   * Throws if the underlying DB write fails.
   */
  updateKnowledge(documentId: string, knowledge: string): Promise<void>
}

export interface AccountKnowledgeOps {
  /** Fetch the account_knowledge content for a user. '' if no row. */
  get(userId: string): Promise<string>
  /** Upsert the account_knowledge row for a user (unique on user_id). */
  upsert(userId: string, content: string): Promise<void>
}

export interface DBAdapter {
  documents: DocumentsOps
  accountKnowledge: AccountKnowledgeOps
}
