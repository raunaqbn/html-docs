-- Migration: Add PDF document type support
-- Run this in Supabase SQL Editor (no local Supabase CLI access).
--
-- Adds a `type` column to distinguish HTML documents from native PDF documents,
-- and a `pdf_storage_path` column to reference the original PDF file in
-- Supabase Storage (doc-images bucket, pdf-uploads/ prefix).
--
-- Existing documents default to 'html'. New PDF imports set type='pdf'.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'html';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS pdf_storage_path TEXT;

-- Index for quick lookups of PDF documents (e.g. for bulk operations)
CREATE INDEX IF NOT EXISTS idx_documents_type ON documents (type) WHERE type != 'html';
