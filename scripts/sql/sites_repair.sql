-- Repair drift in the denormalized documents.site_id column.
--
-- documents.site_id must equal the sites row of the nearest ancestor
-- folder that has one (folder chains are ≤ 25 deep — see
-- lib/access/folder-access.ts MAX_FOLDER_DEPTH). App code maintains it
-- on create/move; run this if a bug or manual DB edit lets it drift.
-- Idempotent; safe to run any time.

with recursive chain as (
  -- Every folder mapped to its ancestor path (self first).
  select f.id as folder_id, f.id as ancestor_id, 0 as depth
  from folders f
  union all
  select c.folder_id, f.parent_folder_id, c.depth + 1
  from chain c
  join folders f on f.id = c.ancestor_id
  where f.parent_folder_id is not null and c.depth < 25
),
resolved as (
  -- Nearest ancestor (lowest depth) that is a site root.
  select distinct on (c.folder_id) c.folder_id, s.id as site_id
  from chain c
  join sites s on s.folder_id = c.ancestor_id
  order by c.folder_id, c.depth
)
update documents d
set site_id = r.site_id
from resolved r
where d.folder_id = r.folder_id
  and d.site_id is distinct from r.site_id;

-- Clear site_id on docs whose folder chain no longer reaches a site.
update documents d
set site_id = null, page_slug = null
where d.site_id is not null
  and (
    d.folder_id is null
    or not exists (
      with recursive up as (
        select d.folder_id as fid
        union all
        select f.parent_folder_id from folders f join up on f.id = up.fid
        where f.parent_folder_id is not null
      )
      select 1 from up join sites s on s.folder_id = up.fid
    )
  );
