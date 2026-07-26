import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDirectDocumentAccess } from './document-access-policy'

const privateDocument = {
  ownerId: 'owner',
  visibility: 'private',
  shareToken: 'secret-token',
  shareCode: 'short-code',
  shareCanEdit: false,
}

test('owner and system admin receive write access', () => {
  assert.deepEqual(
    resolveDirectDocumentAccess(privateDocument, { userId: 'owner' }),
    { canView: true, canEdit: true, tokenMatches: false },
  )
  assert.deepEqual(
    resolveDirectDocumentAccess(privateDocument, { isSystemAdmin: true }),
    { canView: true, canEdit: true, tokenMatches: false },
  )
})

test('collaborator roles distinguish read and write access', () => {
  assert.equal(
    resolveDirectDocumentAccess(privateDocument, {
      userId: 'viewer',
      collaboratorRole: 'viewer',
    }).canEdit,
    false,
  )
  assert.equal(
    resolveDirectDocumentAccess(privateDocument, {
      userId: 'editor',
      collaboratorRole: 'editor',
    }).canEdit,
    true,
  )
})

test('anonymous public access is read-only without an exact edit credential', () => {
  const publicEditable = {
    ...privateDocument,
    visibility: 'public',
    shareCanEdit: true,
  }
  assert.deepEqual(
    resolveDirectDocumentAccess(publicEditable, {}),
    { canView: true, canEdit: false, tokenMatches: false },
  )
  assert.equal(
    resolveDirectDocumentAccess(publicEditable, {
      shareCredential: 'wrong',
    }).canEdit,
    false,
  )
})

test('exact token or short code scopes anonymous edit access to one document', () => {
  const unlistedEditable = {
    ...privateDocument,
    visibility: 'unlisted',
    shareCanEdit: true,
  }
  for (const shareCredential of ['secret-token', 'short-code']) {
    assert.deepEqual(
      resolveDirectDocumentAccess(unlistedEditable, { shareCredential }),
      { canView: true, canEdit: true, tokenMatches: true },
    )
  }
})

test('share_can_edit false keeps exact-token access read-only', () => {
  assert.deepEqual(
    resolveDirectDocumentAccess(privateDocument, {
      shareCredential: 'secret-token',
    }),
    { canView: true, canEdit: false, tokenMatches: true },
  )
})

test('ownerless agent docs keep their token-based editing capability', () => {
  assert.deepEqual(
    resolveDirectDocumentAccess(
      {
        ...privateDocument,
        ownerId: null,
        visibility: 'unlisted',
      },
      { shareCredential: 'secret-token' },
    ),
    { canView: true, canEdit: true, tokenMatches: true },
  )
})
