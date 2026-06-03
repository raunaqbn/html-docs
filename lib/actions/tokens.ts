'use server'

import { revalidatePath } from 'next/cache'
import { getViewer } from '@/lib/auth'
import {
  mintToken,
  listTokens,
  revokeToken,
  type MintedToken,
  type TokenSummary,
} from '@/lib/auth/personal-access-token'

async function requireUserId(): Promise<string> {
  const viewer = await getViewer()
  if (!viewer) throw new Error('Sign in required')
  return viewer.id
}

export async function getMyTokens(): Promise<TokenSummary[]> {
  const userId = await requireUserId()
  return listTokens(userId)
}

export async function createMyToken(name: string): Promise<MintedToken> {
  const userId = await requireUserId()
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Token name is required')
  if (trimmed.length > 80) throw new Error('Token name must be 80 chars or fewer')
  const minted = await mintToken({ userId, name: trimmed })
  revalidatePath('/settings/tokens')
  return minted
}

export async function revokeMyToken(tokenId: string): Promise<boolean> {
  const userId = await requireUserId()
  const ok = await revokeToken({ userId, tokenId })
  revalidatePath('/settings/tokens')
  return ok
}
