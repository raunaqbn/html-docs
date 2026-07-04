-- Custom domains for sites (Phase 4 of the wiki/docs-sites plan).
--
--   custom_domain      — apex or subdomain (e.g. docs.acme.com), unique
--   domain_verified_at — set once the TXT challenge + Vercel domain
--                        attachment succeed; middleware only routes
--                        verified domains
--
-- Run after sites.sql.

alter table sites add column if not exists custom_domain text;
alter table sites add column if not exists domain_verified_at timestamptz;

create unique index if not exists sites_custom_domain_key
  on sites (custom_domain)
  where custom_domain is not null;
