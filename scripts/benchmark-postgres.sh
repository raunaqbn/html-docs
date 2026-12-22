#!/usr/bin/env bash
# Run from the repo root with PostgreSQL 16 tools installed, as a non-root user.
# Both databases are throwaway fixtures on a private Unix socket.
set -euo pipefail
mkdir -p .context/tmp
work=$(mktemp -d "$PWD/.context/tmp/benchmark.XXXXXX")
export PGHOST="$work" PGUSER=benchmark PGPORT=5432
unset PGSERVICE PGDATABASE
initdb -D "$work/db" -U "$PGUSER" --locale=C -E UTF8 -A trust > "$work/init.log"
pg_ctl -D "$work/db" -o "-k $work -c listen_addresses=''" -l "$work/server.log" start
cleanup_benchmark() {
  pg_ctl -D "$work/db" stop && rm -r -- "$work"
}
trap cleanup_benchmark EXIT
git show "${1:-origin/main}:scripts/sql/search_fts.sql" > "$work/before.sql"
# Only the revision / replace / initialization portion needs this fixture.
sed '/^drop function if exists public.append_region_yjs_update/,$d' \
  scripts/sql/region_yjs_collaboration.sql > "$work/regions.sql"
for variant in before after; do
  createdb "$variant"
  runner=(psql -qX -d "$variant" -v ON_ERROR_STOP=1)
  "${runner[@]}" <<'SQL'
create schema auth;
create table auth.users(id uuid primary key);
create table documents (id uuid primary key default gen_random_uuid(), owner_id uuid, site_id uuid, parent_document_id uuid, published_slug text, page_slug text, title text, html_content text, editor_engine text, updated_at timestamptz default now(), page_position int);
create table editable_regions(id uuid primary key default gen_random_uuid(), document_id uuid references documents, region_key text, content text, unique(document_id,region_key));
create table document_comments(id uuid primary key default gen_random_uuid(), document_id uuid, created_at timestamptz default now());
SQL
  "${runner[@]}" -f "$work/before.sql"
  "${runner[@]}" <<'SQL'
insert into documents(title,site_id,owner_id,page_slug)
select 'Test article '||i, md5((i%100)::text)::uuid, md5((i%50)::text)::uuid,'page-'||i
from generate_series(1,1000) i;
insert into editable_regions(document_id, region_key,content)
select id, 'region-'||i, 'sample paragraph ' || i || ' ' || repeat('text about tests and samples ',4)
from documents cross join generate_series(1,25) i;
analyze;
SQL
  "${runner[@]}" -f "$work/regions.sql"
  if [[ "$variant" == after ]]; then
    "${runner[@]}" -f scripts/sql/document_hot_paths.sql -f scripts/sql/search_fts.sql
  fi
  # Verify multi-document statements, conflict updates, single edits,
  # zero-row statements and rollback before taking measurements.
  "${runner[@]}" <<'SQL'
begin;
insert into documents(id) values (md5('a')::uuid),(md5('b')::uuid);
insert into editable_regions(document_id,region_key,content) values
  (md5('a')::uuid,'region-1','first'), (md5('a')::uuid,'region-2','second'),
  (md5('b')::uuid,'region-1','first');
insert into editable_regions(document_id,region_key,content) values
  (md5('a')::uuid,'region-1','edit'), (md5('b')::uuid,'region-2','second')
  on conflict (document_id,region_key) do update set content = excluded.content;
update editable_regions set content='single edit' where document_id=md5('a')::uuid and region_key='region-1';
delete from editable_regions where false;
delete from editable_regions where document_id in (md5('a')::uuid,md5('b')::uuid);
do $$
begin
  if (select content_revision from documents where id=md5('a')::uuid) <> 7
    or (select content_revision from documents where id=md5('b')::uuid) <> 5 then
    raise exception 'Mixed statement revision mismatch';
  end if;
end $$;
rollback;
SQL
  echo "$variant"
  for run in 1 2 3 4 5; do
    "${runner[@]}" <<'SQL'
begin;
insert into documents(id,title) values(md5('big')::uuid,'big');
\timing on
select count(*),sum(length(snippet)) from search_pages('sample',md5('1')::uuid,null,12);
insert into editable_regions(document_id,region_key,content)
select md5('big')::uuid,'region-'||i,'text' from generate_series(1,2501) i;
select replace_region_document(md5('big')::uuid,2502,'html',jsonb_object_agg('region-'||i,'new text'))
from generate_series(1,2501) i;
\timing off
do $$
begin
  if (select content_revision from documents where id=md5('big')::uuid) <> 7505
     or (select count(*) from editable_regions where document_id=md5('big')::uuid and content='new text') <> 2501
     or replace_region_document(md5('big')::uuid,2502,'stale','{}') is not null then
    raise exception 'Revision or region mismatch';
  end if;
end $$;
rollback;
SQL
  done
done
