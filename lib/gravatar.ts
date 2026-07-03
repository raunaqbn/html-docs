// Gravatar URL for an email address, using the SHA-256 hash form
// (https://docs.gravatar.com/api/avatars/hash/). `d=404` makes Gravatar
// return a 404 for addresses with no avatar, so an <img onError> can fall
// back to initials instead of showing Gravatar's generic placeholder.
export async function gravatarUrlFor(
  email: string,
  size = 64,
): Promise<string> {
  const normalized = email.trim().toLowerCase()
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  )
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
  return `https://gravatar.com/avatar/${hash}?s=${size * 2}&d=404`
}
