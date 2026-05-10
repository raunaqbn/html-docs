'use server'

import { createClient } from '@/lib/supabase/server'
import { parseHtml, extractTitle, reconstructHtml } from '@/lib/html-parser'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import type { Document, EditableRegion, DocumentWithRegions } from '@/lib/types'
import { redirect } from 'next/navigation'

/**
 * Import HTML and create a new document
 * If user is not logged in, redirects to editor without saving
 */
export async function importDocument(rawHtml: string, customTitle?: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // Replace Tailwind CDN <script> with a precompiled <style> block before
    // parsing — shadow DOM is invisible to the CDN's runtime class scanner,
    // so without this the imported doc loses every Tailwind utility.
    const preparedHtml = await precompileTailwindForHtml(rawHtml)

    const { shellHtml, regions } = parseHtml(preparedHtml)
    const title = customTitle || extractTitle(rawHtml)
    
    // Create the document (with or without owner)
    const { data: document, error: docError } = await supabase
      .from('documents')
      .insert({
        owner_id: user?.id || null,
        title,
        html_content: shellHtml,
        visibility: user ? 'private' : 'unlisted', // Anonymous docs are unlisted by default
      })
      .select()
      .single()
    
    if (docError) {
      console.error('[v0] Document insert error:', docError)
      throw docError
    }
    
    // Create editable regions
    const regionInserts = Object.entries(regions).map(([regionKey, content]) => ({
      document_id: document.id,
      region_key: regionKey,
      content,
    }))
    
    if (regionInserts.length > 0) {
      const { error: regionsError } = await supabase
        .from('editable_regions')
        .insert(regionInserts)
      
      if (regionsError) {
        console.error('[v0] Regions insert error:', regionsError)
      }
    }
    
    return document
  } catch (error) {
    console.error('[v0] Import document error:', error)
    throw error
  }
}

/**
 * Get all documents for the current user
 */
export async function getDocuments() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    return []
  }
  
  const { data: documents, error } = await supabase
    .from('documents')
    .select('*')
    .eq('owner_id', user.id)
    .order('updated_at', { ascending: false })
  
  if (error) {
    console.error('[v0] Get documents error:', error)
    return []
  }
  
  return documents as Document[]
}

/**
 * Get a single document with its regions
 */
export async function getDocument(id: string): Promise<DocumentWithRegions | null> {
  const supabase = await createClient()
  
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', id)
    .single()
  
  if (docError || !document) {
    console.error('[v0] Get document error:', docError)
    return null
  }
  
  const { data: regions, error: regionsError } = await supabase
    .from('editable_regions')
    .select('*')
    .eq('document_id', id)
  
  if (regionsError) {
    console.error('[v0] Get regions error:', regionsError)
  }
  
  return {
    ...document,
    regions: regions || [],
  } as DocumentWithRegions
}

/**
 * Update a region's content
 */
export async function updateRegion(documentId: string, regionKey: string, content: string) {
  const supabase = await createClient()
  
  const { error } = await supabase
    .from('editable_regions')
    .update({ content, updated_at: new Date().toISOString() })
    .eq('document_id', documentId)
    .eq('region_key', regionKey)
  
  if (error) {
    console.error('[v0] Update region error:', error)
    throw error
  }
  
  // Update document's updated_at
  await supabase
    .from('documents')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', documentId)
  
  return true
}

/**
 * Update document title
 */
export async function updateDocumentTitle(id: string, title: string) {
  const supabase = await createClient()
  
  const { error } = await supabase
    .from('documents')
    .update({ title, updated_at: new Date().toISOString() })
    .eq('id', id)
  
  if (error) {
    console.error('[v0] Update title error:', error)
    throw error
  }
  
  return true
}

/**
 * Delete a document
 */
export async function deleteDocument(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('Must be logged in to delete documents')
  }
  
  const { error } = await supabase
    .from('documents')
    .delete()
    .eq('id', id)
    .eq('owner_id', user.id)
  
  if (error) {
    console.error('[v0] Delete document error:', error)
    throw error
  }
  
  return true
}

/**
 * Get rendered HTML for a document
 */
export async function getRenderedHtml(documentId: string): Promise<string> {
  const supabase = await createClient()
  
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .single()
  
  if (docError || !document) {
    return ''
  }
  
  const { data: regions, error: regionsError } = await supabase
    .from('editable_regions')
    .select('region_key, content')
    .eq('document_id', documentId)
  
  if (regionsError || !regions) {
    return document.html_content
  }
  
  const regionMap = regions.reduce((acc, r) => {
    acc[r.region_key] = r.content
    return acc
  }, {} as Record<string, string>)
  
  return reconstructHtml(document.html_content, regionMap)
}

/**
 * Update document visibility
 */
export async function updateDocumentVisibility(documentId: string, visibility: 'private' | 'unlisted' | 'public') {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('Must be logged in to change visibility')
  }
  
  const { error } = await supabase
    .from('documents')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('owner_id', user.id)
  
  if (error) {
    console.error('[v0] Update visibility error:', error)
    throw error
  }
  
  return true
}

/**
 * Re-detect editable regions in an existing document.
 * Reconstructs the full HTML, runs it through the latest parser, and replaces
 * the document's regions. Existing edits are preserved by mapping content
 * from old regions to new ones where keys match.
 */
export async function redetectRegions(documentId: string) {
  const supabase = await createClient()
  
  // Fetch current document and its regions
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .single()
  
  if (docError || !document) {
    throw new Error('Document not found')
  }
  
  const { data: oldRegions } = await supabase
    .from('editable_regions')
    .select('*')
    .eq('document_id', documentId)
  
  // Reconstruct full HTML from current shell + region content
  const oldRegionMap = (oldRegions || []).reduce((acc, r) => {
    acc[r.region_key] = r.content
    return acc
  }, {} as Record<string, string>)
  
  const fullHtml = reconstructHtml(document.html_content, oldRegionMap)
  
  // Re-parse with latest parser
  const { shellHtml, regions: newRegions } = parseHtml(fullHtml)
  
  // Update document's html_content to new shell
  const { error: updateError } = await supabase
    .from('documents')
    .update({ 
      html_content: shellHtml,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  
  if (updateError) {
    console.error('[v0] Update document HTML error:', updateError)
    throw updateError
  }
  
  // Delete old regions and insert new ones
  await supabase
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  
  const regionInserts = Object.entries(newRegions).map(([regionKey, content]) => ({
    document_id: documentId,
    region_key: regionKey,
    content,
  }))
  
  if (regionInserts.length > 0) {
    const { error: insertError } = await supabase
      .from('editable_regions')
      .insert(regionInserts)
    
    if (insertError) {
      console.error('[v0] Insert new regions error:', insertError)
      throw insertError
    }
  }
  
  return {
    regionCount: regionInserts.length,
    previousCount: (oldRegions || []).length,
  }
}

/**
 * Claim an anonymous document (transfer ownership). Idempotent: if the
 * caller already owns it, or someone else does, this is a silent no-op so
 * page reloads with `?claim=true` don't 500.
 */
export async function claimDocument(documentId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return false

  const { data: doc } = await supabase
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .single()

  // Already owned (by anyone) — nothing to do.
  if (doc?.owner_id) return doc.owner_id === user.id

  const { error } = await supabase
    .from('documents')
    .update({
      owner_id: user.id,
      visibility: 'private',
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
    .is('owner_id', null)

  if (error) {
    console.error('[v0] Claim document error:', error)
    return false
  }

  return true
}
