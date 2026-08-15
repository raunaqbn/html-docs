-- Read-only production security checks. A healthy deployment returns:
--   tables_without_rls = 0
--   public_security_definers = 0
--   unexpected_role_callable_security_definers = 0
--   publicly_readable_sensitive_policies = 0

with public_tables as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
)
select
  count(*) filter (where not relrowsecurity) as tables_without_rls,
  count(*) as public_table_count
from public_tables;

select count(*) as public_security_definers
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and exists (
    select 1
    from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where acl.grantee = 0
      and acl.privilege_type = 'EXECUTE'
  );

-- RLS predicates and Realtime/domain resolvers deliberately need narrowly
-- scoped role grants. Any other SECURITY DEFINER function callable by an API
-- role is a regression.
select count(*) as unexpected_role_callable_security_definers
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl on true
join pg_roles granted_role on granted_role.oid = acl.grantee
where n.nspname = 'public'
  and p.prosecdef
  and acl.privilege_type = 'EXECUTE'
  and granted_role.rolname in ('anon', 'authenticated')
  and not (
    (granted_role.rolname = 'anon' and p.proname in (
      'current_user_can_read_document',
      'resolve_verified_site_slug'
    ))
    or
    (granted_role.rolname = 'authenticated' and p.proname in (
      'can_read_region_yjs_realtime_topic',
      'can_read_structured_realtime_topic',
      'current_user_can_access_workspace',
      'current_user_can_edit_document',
      'current_user_can_manage_document',
      'current_user_can_read_document',
      'current_user_is_workspace_admin',
      'resolve_verified_site_slug'
    ))
  );

with sensitive(table_name) as (
  values
    ('access_requests'),
    ('agent_api_keys'),
    ('ai_chat_messages'),
    ('billing_subscriptions'),
    ('chat_session_messages'),
    ('chat_sessions'),
    ('document_chunks'),
    ('document_share_links'),
    ('document_sources'),
    ('document_views'),
    ('enterprise_leads'),
    ('feedback'),
    ('integration_connections'),
    ('notifications'),
    ('oauth_authorization_codes'),
    ('oauth_grants'),
    ('oauth_tokens'),
    ('rate_limits'),
    ('security_audit_events'),
    ('webhook_deliveries'),
    ('webhooks'),
    ('workspace_audit_events')
)
select count(*) as publicly_readable_sensitive_policies
from pg_policies p
join sensitive s on s.table_name = p.tablename
where p.schemaname = 'public'
  and p.cmd in ('SELECT', 'ALL')
  and ('public' = any (p.roles) or 'anon' = any (p.roles));

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname in ('public', 'storage', 'realtime')
order by schemaname, tablename, policyname;

select
  event_object_schema,
  event_object_table,
  trigger_name
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in ('security_audit_capture', 'security_audit_events_immutable')
order by event_object_table;
