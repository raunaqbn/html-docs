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

-- The account-level second brain searches every document owned by one user,
-- including personal documents and documents assigned to a team workspace.
-- Authorization is enforced by the caller's agent/device credential.
create or replace function search_owner_chunks(
  p_owner_id uuid,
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
  eligible as (
    select c.*,
           coalesce(d.parent_document_id, d.id) as result_document_id
    from document_chunks c
    join documents d on d.id = c.document_id
    join documents root on root.id = coalesce(d.parent_document_id, d.id)
    where d.owner_id = p_owner_id
      and root.owner_id = p_owner_id
  ),
  vec as (
    select c.id, c.result_document_id, c.content,
           row_number() over (order by c.embedding <=> p_query_embedding asc) as rnk
    from eligible c
    where c.embedding is not null
    order by c.embedding <=> p_query_embedding asc
    limit 200
  ),
  kw as (
    select c.id, c.result_document_id, c.content,
           row_number() over (order by ts_rank(c.tsv, q.tsq) desc) as rnk
    from eligible c, q
    where c.tsv @@ q.tsq
    order by ts_rank(c.tsv, q.tsq) desc
    limit 200
  ),
  fused as (
    select coalesce(v.id, k.id) as chunk_id,
           coalesce(v.result_document_id, k.result_document_id) as document_id,
           coalesce(v.content, k.content) as content,
           coalesce(1.0 / (60 + v.rnk), 0) + coalesce(1.0 / (60 + k.rnk), 0) as rrf
    from vec v
    full outer join kw k on v.id = k.id
  ),
  best as (
    select distinct on (f.document_id) f.document_id, f.content, f.rrf
    from fused f
    order by f.document_id, f.rrf desc
  )
  select b.document_id,
         d.title,
         left(b.content, 500) as snippet,
         b.rrf::real as score
  from best b
  join documents d on d.id = b.document_id
  order by b.rrf desc
  limit greatest(1, least(p_limit, 50));
$$;

comment on function search_owner_chunks is
  'Hybrid semantic + keyword search across every document owned by one authenticated account.';

-- Keyword-only fallback used when the embedding provider is unavailable. The
-- caller must provide exactly one scope and enforce membership/ownership.
create or replace function search_knowledge_chunks_keyword(
  p_query_text text,
  p_workspace_id uuid default null,
  p_owner_id uuid default null,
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
  ranked as (
    select coalesce(d.parent_document_id, d.id) as document_id,
           c.content,
           ts_rank(c.tsv, q.tsq) as score,
           row_number() over (
             partition by coalesce(d.parent_document_id, d.id)
             order by ts_rank(c.tsv, q.tsq) desc
           ) as doc_rank
    from document_chunks c
    join documents d on d.id = c.document_id
    join documents root on root.id = coalesce(d.parent_document_id, d.id)
    cross join q
    where c.tsv @@ q.tsq
      and (p_workspace_id is null or root.workspace_id = p_workspace_id)
      and (p_owner_id is null or (d.owner_id = p_owner_id and root.owner_id = p_owner_id))
      and (p_workspace_id is not null or p_owner_id is not null)
  )
  select r.document_id,
         d.title,
         left(r.content, 500) as snippet,
         r.score::real
  from ranked r
  join documents d on d.id = r.document_id
  where r.doc_rank = 1
  order by r.score desc
  limit greatest(1, least(p_limit, 50));
$$;

comment on function search_knowledge_chunks_keyword is
  'Keyword-only fallback for permission-scoped personal and workspace knowledge retrieval.';

-- Compact readiness summary for the Workspace Ask UI. Keeping the distinct
-- counts in Postgres avoids the Supabase 1,000-row response cap for large
-- workspaces with many chunks per document.
create or replace function workspace_search_status(
  p_workspace_id uuid
) returns table (
  document_count bigint,
  indexed_document_count bigint,
  pending_document_count bigint,
  failed_document_count bigint,
  last_indexed_at timestamptz
) language sql stable as $$
  select
    (
      select count(*)
      from documents d
      where d.workspace_id = p_workspace_id
        and d.parent_document_id is null
    ) as document_count,
    (
      select count(distinct c.document_id)
      from document_chunks c
      where c.workspace_id = p_workspace_id
    ) as indexed_document_count,
    (
      select count(distinct j.document_id)
      from workspace_index_jobs j
      where j.workspace_id = p_workspace_id
        and j.state = 'pending'
    ) as pending_document_count,
    (
      select count(distinct j.document_id)
      from workspace_index_jobs j
      where j.workspace_id = p_workspace_id
        and j.state = 'error'
    ) as failed_document_count,
    (
      select max(c.updated_at)
      from document_chunks c
      where c.workspace_id = p_workspace_id
    ) as last_indexed_at;
$$;

comment on function workspace_search_status is
  'Aggregate search-index readiness for a workspace without transferring chunk rows.';

create or replace function owner_search_status(
  p_owner_id uuid
) returns table (
  document_count bigint,
  indexed_document_count bigint,
  pending_document_count bigint,
  failed_document_count bigint,
  last_indexed_at timestamptz
) language sql stable as $$
  select
    (
      select count(*)
      from documents d
      where d.owner_id = p_owner_id
        and d.parent_document_id is null
    ) as document_count,
    (
      select count(distinct c.document_id)
      from document_chunks c
      join documents d on d.id = c.document_id
      where d.owner_id = p_owner_id
        and d.parent_document_id is null
    ) as indexed_document_count,
    (
      select count(distinct j.document_id)
      from workspace_index_jobs j
      join documents d on d.id = j.document_id
      where d.owner_id = p_owner_id
        and d.parent_document_id is null
        and j.state = 'pending'
    ) as pending_document_count,
    (
      select count(distinct j.document_id)
      from workspace_index_jobs j
      join documents d on d.id = j.document_id
      where d.owner_id = p_owner_id
        and d.parent_document_id is null
        and j.state = 'error'
    ) as failed_document_count,
    (
      select max(c.updated_at)
      from document_chunks c
      join documents d on d.id = c.document_id
      where d.owner_id = p_owner_id
        and d.parent_document_id is null
    ) as last_indexed_at;
$$;

comment on function owner_search_status is
  'Aggregate search-index readiness for one authenticated account library.';

-- Exact reconciliation input for the asynchronous indexer. A SQL anti-join
-- advances through the complete library instead of repeatedly sampling the
-- first client-side page of documents.
create or replace function list_unindexed_knowledge_documents(
  p_limit int default 20
) returns table (
  id uuid,
  workspace_id uuid
) language sql stable as $$
  select d.id, d.workspace_id
  from documents d
  where (d.owner_id is not null or d.workspace_id is not null)
    and not exists (
      select 1
      from document_chunks c
      where c.document_id = d.id
    )
  order by d.updated_at desc, d.id
  limit greatest(1, least(p_limit, 100));
$$;

comment on function list_unindexed_knowledge_documents is
  'Returns owned or workspace documents (including child tabs) missing semantic chunks for the service-role indexer.';

-- Every search call is permission-checked in application code and executed by
-- the service role. Do not expose caller-supplied scope IDs as public RPCs.
revoke execute on function search_workspace_chunks(uuid, vector, text, int)
  from public, anon, authenticated;
revoke execute on function search_owner_chunks(uuid, vector, text, int)
  from public, anon, authenticated;
revoke execute on function search_knowledge_chunks_keyword(text, uuid, uuid, int)
  from public, anon, authenticated;
revoke execute on function workspace_search_status(uuid)
  from public, anon, authenticated;
revoke execute on function owner_search_status(uuid)
  from public, anon, authenticated;
revoke execute on function list_unindexed_knowledge_documents(int)
  from public, anon, authenticated;

grant execute on function search_workspace_chunks(uuid, vector, text, int)
  to service_role;
grant execute on function search_owner_chunks(uuid, vector, text, int)
  to service_role;
grant execute on function search_knowledge_chunks_keyword(text, uuid, uuid, int)
  to service_role;
grant execute on function workspace_search_status(uuid)
  to service_role;
grant execute on function owner_search_status(uuid)
  to service_role;
grant execute on function list_unindexed_knowledge_documents(int)
  to service_role;
