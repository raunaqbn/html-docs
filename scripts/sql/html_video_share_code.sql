-- Short, stable public player links for completed HTML videos.
--
-- A rendered MP4 already lives in the public doc-videos bucket. The share
-- code replaces the long storage-provider URL with /v/<share_code>, a clean
-- HTML Docs player page suitable for messages, documents, and link previews.
-- Safe to run repeatedly.

alter table video_compositions
  add column if not exists share_code text;

alter table video_compositions
  alter column share_code
  set default substring(replace(gen_random_uuid()::text, '-', '') from 1 for 10);

update video_compositions
set share_code = substring(replace(gen_random_uuid()::text, '-', '') from 1 for 10)
where share_code is null;

create unique index if not exists video_compositions_share_code_key
  on video_compositions (share_code);

alter table video_compositions
  alter column share_code set not null;

comment on column video_compositions.share_code is
  'Short stable code for the public HTML Docs video player at /v/<share_code>.';
