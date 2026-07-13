-- Durable fixed-window rate limiter for cross-instance endpoints (the workspace
-- search API). The in-memory limiter (lib/rate-limit.ts) is per-serverless-
-- instance; on Vercel that means N instances each allow the full quota. This
-- Postgres-backed counter is shared across instances.
--
-- Idempotent. (Old windows accumulate; a periodic prune of window_start <
-- now() - interval is a cheap follow-up.)

create table if not exists rate_limits (
  bucket_key   text not null,
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (bucket_key, window_start)
);

create index if not exists rate_limits_window_idx on rate_limits (window_start);

alter table rate_limits disable row level security;

-- Atomically record a hit and return whether the caller is still within p_limit
-- for the current window (window_start floored to p_window_seconds).
create or replace function rate_limit_hit(
  p_key text,
  p_limit int,
  p_window_seconds int
) returns boolean language plpgsql as $$
declare
  w timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );
  c int;
begin
  insert into rate_limits (bucket_key, window_start, count)
  values (p_key, w, 1)
  on conflict (bucket_key, window_start)
  do update set count = rate_limits.count + 1
  returning count into c;
  return c <= p_limit;
end;
$$;

comment on function rate_limit_hit is
  'Durable fixed-window rate limit: records a hit for p_key and returns true if still within p_limit for the current p_window_seconds window.';
