/**
 * Shared contract for every auth adapter implementation.
 *
 * Both impl/public (Supabase Auth via cookie session) and the future
 * impl/meta (@nest/intern-auth OIDC via injected headers) must
 * satisfy this interface. Call sites in lib/actions/* and app/api/*
 * depend only on this shape.
 *
 * The Viewer shape normalizes the identity fields that exist on both
 * sides. On public these come from Supabase's `auth.users` row plus
 * `user_metadata`; on meta they come from @nest/intern-auth's
 * `useInternAuth().user` (unixname / FBID / full_name / email).
 */

export interface Viewer {
  /** Stable user id. UUID on public; FBID on meta. Compare by string equality only. */
  id: string
  /** Primary email. Always present on meta; usually present on public. */
  email: string | null
  /** Short display name ("Raunaq"). Null if user never set one (public). */
  displayName: string | null
  /** Full name ("Raunaq Naidu"). Null on public if missing from user_metadata. */
  fullName: string | null
}
