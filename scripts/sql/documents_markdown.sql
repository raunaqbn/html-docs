-- First-class Markdown source support.
--
-- Markdown documents use the structured editor and keep compiled HTML as a
-- rendering/search/publishing projection. source_markdown is the portable
-- source returned by Markdown downloads and API reads.

alter table public.documents
  add column if not exists source_format text not null default 'html';

alter table public.documents
  add column if not exists source_markdown text;

alter table public.documents
  add column if not exists markdown_dialect text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'documents_source_format_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_source_format_check
      check (source_format in ('html', 'markdown'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'documents_markdown_dialect_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_markdown_dialect_check
      check (markdown_dialect is null or markdown_dialect = 'gfm');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'documents_markdown_source_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_markdown_source_check
      check (
        source_format <> 'markdown'
        or (source_markdown is not null and markdown_dialect = 'gfm')
      );
  end if;
end
$$;

create index if not exists documents_markdown_source_idx
  on public.documents (updated_at desc)
  where source_format = 'markdown';

comment on column public.documents.source_format is
  'Portable source format. Markdown documents still render through a compiled HTML projection.';
comment on column public.documents.source_markdown is
  'Current canonical Markdown source, including preserved YAML frontmatter.';
comment on column public.documents.markdown_dialect is
  'Markdown dialect used by the parser/serializer; currently GFM.';
