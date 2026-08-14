-- Semantic-search store for Workspaces: per-document text chunks + their
-- embeddings (pgvector) and an FTS vector, enabling HYBRID (vector + keyword)
-- retrieval across a workspace's docs. Populated asynchronously by the
-- workspace indexer (app/api/cron/workspace-index + lib/ai/embeddings.ts) —
-- triggers can't call an embedding API, so this is a queue-driven pipeline.
--
-- workspace_id is denormalized so a membership-filtered scan is a single fast
-- predicate. Idempotent: safe to re-run.

create extension if not exists vector;

create table if not exists document_chunks (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references documents (id) on delete cascade,
  workspace_id  uuid references workspaces (id) on delete cascade,
  chunk_index   int not null,
  content       text not null,
  embedding     vector(1536),
  tsv           tsvector,
  updated_at    timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists document_chunks_doc_idx on document_chunks (document_id);
create index if not exists document_chunks_ws_idx on document_chunks (workspace_id);
create index if not exists document_chunks_tsv_idx on document_chunks using gin (tsv);

-- Cosine-similarity ANN index. HNSW (pgvector >= 0.5, available on Supabase);
-- if a target lacks HNSW, swap for ivfflat (needs a `lists` param + ANALYZE).
create index if not exists document_chunks_embedding_idx
  on document_chunks using hnsw (embedding vector_cosine_ops);

-- The app and indexer access this store only through the service role. Keep
-- raw embeddings and private document passages unavailable to browser clients.
alter table document_chunks enable row level security;

comment on table document_chunks is
  'Per-document text chunks + pgvector embeddings + FTS for workspace hybrid search. Populated by the async workspace indexer.';

-- Maintain the FTS vector (and updated_at) from content so the indexer only has
-- to write content + embedding. Mirrors the trigger style in search_fts.sql.
create or replace function document_chunks_tsv_update() returns trigger as $$
begin
  new.tsv := to_tsvector('english', coalesce(new.content, ''));
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists document_chunks_tsv_trigger on document_chunks;
create trigger document_chunks_tsv_trigger
  before insert or update of content on document_chunks
  for each row execute function document_chunks_tsv_update();
