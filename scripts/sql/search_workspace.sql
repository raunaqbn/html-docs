-- Hybrid workspace search RPC — the core of "agentic search across a
-- workspace". Fuses semantic (pgvector cosine over document_chunks.embedding)
-- and keyword (FTS over document_chunks.tsv) results with Reciprocal Rank
-- Fusion, then returns the best-matching chunk per document. Membership is
-- enforced by the CALLER (lib/access/workspace-access.ts) — this RPC only
-- scopes to p_workspace_id.
--
-- Requires: document_chunks.sql (pgvector + tsv). Idempotent.

create or replace function search_workspace_chunks(
  p_workspace_id uuid,
  p_query_embedding vector(1536),
  p_query_text text,
  p_limit int default 20
) returns table (
  document_id uuid,
  title text,
  snippet text,
  score real
) language sql stable as $$
  with q as (
    select websearch_to_tsquery('english', p_query_text) as tsq
  ),
  vec as (
    -- Top semantic matches (cosine distance; smaller = closer).
    select c.id, c.document_id, c.content,
           row_number() over (order by c.embedding <=> p_query_embedding asc) as rnk
    from document_chunks c
    where c.workspace_id = p_workspace_id
      and c.embedding is not null
    order by c.embedding <=> p_query_embedding asc
    limit 200
  ),
  kw as (
    -- Top keyword matches.
    select c.id, c.document_id, c.content,
           row_number() over (order by ts_rank(c.tsv, q.tsq) desc) as rnk
    from document_chunks c, q
    where c.workspace_id = p_workspace_id
      and c.tsv @@ q.tsq
    limit 200
  ),
  fused as (
    -- Reciprocal Rank Fusion (k = 60) across the two ranked lists.
    select coalesce(v.id, k.id) as chunk_id,
           coalesce(v.document_id, k.document_id) as document_id,
           coalesce(v.content, k.content) as content,
           coalesce(1.0 / (60 + v.rnk), 0) + coalesce(1.0 / (60 + k.rnk), 0) as rrf
    from vec v
    full outer join kw k on v.id = k.id
  ),
  best as (
    -- Best chunk per document.
    select distinct on (f.document_id) f.document_id, f.content, f.rrf
    from fused f
    order by f.document_id, f.rrf desc
  )
  select b.document_id,
         d.title,
         left(b.content, 300) as snippet,
         b.rrf::real as score
  from best b
  join documents d on d.id = b.document_id
  order by b.rrf desc
  limit p_limit;
$$;

comment on function search_workspace_chunks is
  'Hybrid (vector + FTS, RRF) search over a workspace''s document_chunks. Membership must be checked by the caller.';
