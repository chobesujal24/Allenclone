-- ============================================================================
-- Allenclone 1.6 · Supabase schema
--
-- Paste this whole file into Supabase → SQL Editor and press Run.
-- It is idempotent: run it again after an update. It never deletes your data.
--
-- What it sets up
--   workspaces      one row per account: the whole library as one JSON document
--   user_progress   watch progress and practice, one row per lecture / list
--   user_doubts     Allie AI doubts, one row per doubt
--   allenc-media    private Storage bucket for pictures, PDFs and recordings
--
-- Row Level Security is on for every table. A signed-in user can only reach
-- rows (and files) that belong to auth.uid(). Nobody can read anything without
-- signing in. The app only ever uses the publishable key.
-- ============================================================================


-- ---------------------------------------------------------------- workspaces

create table if not exists public.workspaces (
  id               uuid        primary key default gen_random_uuid(),
  owner_id         uuid        not null unique references auth.users(id) on delete cascade,
  access_code      text        unique,
  is_default_owner boolean     not null default false,
  profile_name     text,
  payload          jsonb       not null,
  -- Goes up by one on every save. A device sends the number it last saw, so two
  -- devices saving at the same moment can never silently overwrite each other.
  revision         bigint      not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.workspaces add column if not exists revision   bigint      not null default 1;
alter table public.workspaces add column if not exists created_at timestamptz not null default now();

-- "alnc-2026" and "ALNC-2026" are the same code.
create unique index if not exists workspaces_access_code_ci on public.workspaces (upper(access_code));
-- There is one default account.
create unique index if not exists workspaces_one_default on public.workspaces (is_default_owner) where is_default_owner;


-- ------------------------------------------------------------- user_progress

create table if not exists public.user_progress (
  owner_id          uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  kind              text        not null check (kind in ('lecture', 'state')),
  item_id           text        not null check (char_length(item_id) between 1 and 120),
  data              jsonb       not null default '{}'::jsonb,
  deleted           boolean     not null default false,
  client_updated_at timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (owner_id, kind, item_id)
);
create index if not exists user_progress_changes on public.user_progress (owner_id, updated_at);


-- --------------------------------------------------------------- user_doubts

create table if not exists public.user_doubts (
  owner_id          uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  doubt_id          text        not null check (char_length(doubt_id) between 1 and 120),
  status            text        not null default 'thinking',
  data              jsonb       not null default '{}'::jsonb,
  deleted           boolean     not null default false,
  client_updated_at timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (owner_id, doubt_id)
);
create index if not exists user_doubts_changes on public.user_doubts (owner_id, updated_at);


-- ------------------------------------------------------------------ triggers

-- Stamps every save, and guards the default account. Only the SQL editor can
-- hand out the default seat or the ALNC-2026 code: a request from the app
-- cannot claim either one, whatever it sends.
create or replace function public.allenc_guard_workspace()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.id         := old.id;
    new.owner_id   := old.owner_id;
    new.created_at := old.created_at;
    new.revision   := old.revision + 1;
  else
    new.revision   := 1;
  end if;
  new.updated_at  := now();
  new.access_code := nullif(btrim(new.access_code), '');

  if current_user in ('anon', 'authenticated') then
    new.is_default_owner := case when tg_op = 'UPDATE' then old.is_default_owner else false end;
    if upper(new.access_code) = 'ALNC-2026' and not new.is_default_owner then
      raise exception 'This access code is reserved.' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists allenc_guard_workspace on public.workspaces;
create trigger allenc_guard_workspace
  before insert or update on public.workspaces
  for each row execute function public.allenc_guard_workspace();

-- A phone that was offline can send an old position after a newer one was
-- saved elsewhere. The newer one stays.
create or replace function public.allenc_keep_newest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.client_updated_at := least(new.client_updated_at, now());
  if tg_op = 'UPDATE' and new.client_updated_at < old.client_updated_at then
    return old;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists allenc_keep_newest on public.user_progress;
create trigger allenc_keep_newest
  before insert or update on public.user_progress
  for each row execute function public.allenc_keep_newest();

drop trigger if exists allenc_keep_newest on public.user_doubts;
create trigger allenc_keep_newest
  before insert or update on public.user_doubts
  for each row execute function public.allenc_keep_newest();


-- -------------------------------------------------------- row level security

alter table public.workspaces    enable row level security;
alter table public.user_progress enable row level security;
alter table public.user_doubts   enable row level security;

drop policy if exists "workspaces: owner reads"   on public.workspaces;
drop policy if exists "workspaces: owner creates" on public.workspaces;
drop policy if exists "workspaces: owner updates" on public.workspaces;
drop policy if exists "workspaces: owner deletes" on public.workspaces;
create policy "workspaces: owner reads"   on public.workspaces for select to authenticated using (owner_id = (select auth.uid()));
create policy "workspaces: owner creates" on public.workspaces for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "workspaces: owner updates" on public.workspaces for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "workspaces: owner deletes" on public.workspaces for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "user_progress: owner reads"   on public.user_progress;
drop policy if exists "user_progress: owner creates" on public.user_progress;
drop policy if exists "user_progress: owner updates" on public.user_progress;
drop policy if exists "user_progress: owner deletes" on public.user_progress;
create policy "user_progress: owner reads"   on public.user_progress for select to authenticated using (owner_id = (select auth.uid()));
create policy "user_progress: owner creates" on public.user_progress for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "user_progress: owner updates" on public.user_progress for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "user_progress: owner deletes" on public.user_progress for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "user_doubts: owner reads"   on public.user_doubts;
drop policy if exists "user_doubts: owner creates" on public.user_doubts;
drop policy if exists "user_doubts: owner updates" on public.user_doubts;
drop policy if exists "user_doubts: owner deletes" on public.user_doubts;
create policy "user_doubts: owner reads"   on public.user_doubts for select to authenticated using (owner_id = (select auth.uid()));
create policy "user_doubts: owner creates" on public.user_doubts for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "user_doubts: owner updates" on public.user_doubts for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "user_doubts: owner deletes" on public.user_doubts for delete to authenticated using (owner_id = (select auth.uid()));

-- Signed-out visitors get no table access at all, not even an empty list.
revoke all on public.workspaces, public.user_progress, public.user_doubts from public, anon, authenticated;
grant select, insert, update, delete on public.workspaces, public.user_progress, public.user_doubts to authenticated;
grant all on public.workspaces, public.user_progress, public.user_doubts to service_role;


-- ----------------------------------------------------------------- functions

-- Gives the default ALNC-2026 seat to one user. Run it once from the SQL
-- editor, after adding that user under Authentication → Users:
--
--     select public.claim_default_account('you@example.com');
--
-- The next sign-in with that account fills it with the full Sujal Chobe
-- library. The app itself is not allowed to call this function.
create or replace function public.claim_default_account(owner_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid;
  holder uuid;
begin
  select u.id into uid from auth.users u where lower(u.email) = lower(btrim(owner_email));
  if uid is null then
    raise exception 'No user has the email %. Add it first under Authentication → Users.', owner_email;
  end if;

  select w.owner_id into holder from public.workspaces w where w.is_default_owner;
  if holder is not null and holder <> uid then
    raise exception 'ALNC-2026 already belongs to another user. Release it first: update public.workspaces set is_default_owner = false, access_code = null where is_default_owner;';
  end if;

  insert into public.workspaces as w (owner_id, access_code, is_default_owner, profile_name, payload)
  values (uid, 'ALNC-2026', true, 'Sujal Chobe', '{}'::jsonb)
  on conflict (owner_id) do update
    set payload          = case when w.is_default_owner then w.payload else '{}'::jsonb end,
        profile_name     = case when w.is_default_owner then w.profile_name else 'Sujal Chobe' end,
        access_code      = 'ALNC-2026',
        is_default_owner = true;

  return 'ALNC-2026 now belongs to ' || lower(btrim(owner_email)) || '. Sign in with that email (or the code) and its password.';
end;
$$;
revoke all on function public.claim_default_account(text) from public, anon, authenticated;

-- "Delete account" in the app. It can only remove the person who calls it; their
-- workspace, progress and doubts go with them.
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;


-- ------------------------------------------------------------------- storage

-- Private bucket. Every file lives in a folder named after its owner's id, and
-- the policies below only open that folder to that owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'allenc-media', 'allenc-media', false, 52428800,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime', 'audio/mpeg', 'audio/mp4']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "allenc-media: owner reads"   on storage.objects;
drop policy if exists "allenc-media: owner uploads" on storage.objects;
drop policy if exists "allenc-media: owner updates" on storage.objects;
drop policy if exists "allenc-media: owner deletes" on storage.objects;
create policy "allenc-media: owner reads"   on storage.objects for select to authenticated
  using (bucket_id = 'allenc-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "allenc-media: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'allenc-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "allenc-media: owner updates" on storage.objects for update to authenticated
  using (bucket_id = 'allenc-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'allenc-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "allenc-media: owner deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'allenc-media' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- ------------------------------------------------------------------- finish

-- Tell the API about the new tables straight away.
notify pgrst, 'reload schema';

-- All three rows should say "true".
select tablename as "table", rowsecurity as "row level security"
from pg_tables
where schemaname = 'public' and tablename in ('workspaces', 'user_progress', 'user_doubts')
order by tablename;
