-- Push authorization depends on the membership flags. Profile owners may edit
-- their preferences, but only an active admin or a trusted DB role may change
-- the flags. Keep existing admin actions and service-role maintenance working.
create function public.guard_member_authorization_flags()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (old.is_admin is distinct from new.is_admin or old.is_active is distinct from new.is_active)
     and not public.auth_is_admin() then
    raise insufficient_privilege using message = 'Only an active admin may change membership status.';
  end if;
  return new;
end;
$$;
create trigger guard_member_authorization_flags before update of is_admin, is_active
  on public.members for each row execute function public.guard_member_authorization_flags();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  platform text not null default 'web' check (platform in ('web', 'ios', 'android')),
  endpoint text unique not null check (length(endpoint) between 1 and 2048),
  p256dh text,
  auth text,
  user_agent text check (length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (platform <> 'web' or (p256dh is not null and auth is not null
    and length(p256dh) <= 88 and length(auth) <= 24))
);
create index push_subscriptions_member on public.push_subscriptions(member_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (member_id, platform, endpoint, p256dh, auth, user_agent, updated_at),
      update (member_id, platform, endpoint, p256dh, auth, user_agent, updated_at)
  on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
create policy manage_own_push_subscriptions on public.push_subscriptions
  for all to authenticated
  using (member_id = (select auth.uid()) and exists (
    select 1 from public.members where id = (select auth.uid()) and is_active
  ))
  with check (member_id = (select auth.uid()) and platform = 'web' and exists (
    select 1 from public.members where id = (select auth.uid()) and is_active
  ));

-- Persist the intended members without retaining endpoint credentials in the audit.
-- A unique request ID is claimed before contacting any provider.
create table public.push_sends (
  id uuid primary key,
  sender_id uuid not null,
  sender_name text not null,
  created_at timestamptz not null default now(),
  title text not null,
  body text not null,
  url text not null,
  recipient_ids uuid[] not null,
  members integer not null check (members = cardinality(recipient_ids)),
  devices integer not null check (devices >= members),
  delivered integer not null default 0 check (delivered >= 0),
  failed integer not null default 0 check (failed >= 0),
  status text not null default 'sending' check (status in ('sending', 'complete', 'interrupted')),
  check (delivered + failed <= devices),
  check (status <> 'complete' or delivered + failed = devices)
);
create index push_sends_created on public.push_sends(created_at desc);
alter table public.push_sends enable row level security;
revoke all on public.push_sends from public, anon, authenticated;
grant all on public.push_sends to service_role;
