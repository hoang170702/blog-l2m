-- Image storage: three tiers. New uploads go to the target chosen by the site setting
-- `upload_target`: 'supabase' (Supabase Storage, default), 'r2' (Cloudflare R2, served at /img/<key>)
-- or 'drive' (Google Drive, the last resort, served at /img/gd/<file id>). Each tier is read by its
-- own reference form: a plain value is a Supabase path, `r2:<key>` an R2 object, `gd:<id>` a Drive file.
-- The Pages Functions call the RPCs below with the uploader's own token, so auth.uid() and RLS apply.
-- Nothing changes for existing covers and avatars: they keep their Supabase paths.

-- ---------------------------------------------------------------------------
-- Site settings: readable by everyone, changed only by admins
-- ---------------------------------------------------------------------------

create table public.site_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  constraint upload_target_value check (key <> 'upload_target' or value in ('supabase', 'r2', 'drive'))
);

alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;

create policy "everyone reads site settings" on public.site_settings for select to anon, authenticated
  using (true);
create policy "admins add site settings" on public.site_settings for insert to authenticated
  with check (private.is_admin());
create policy "admins change site settings" on public.site_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

insert into public.site_settings (key, value) values ('upload_target', 'supabase')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Upload log: one row per reserved R2 or Drive object, owned by the uploader. It is the quota count
-- for every new upload (Supabase Storage uploads are counted from storage.objects). No client can
-- read or write it.
-- ---------------------------------------------------------------------------

create table private.r2_uploads (
  object_key text primary key check (object_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$'),
  author_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.r2_uploads enable row level security;
revoke all on private.r2_uploads from public, anon, authenticated;

-- Google Drive files, one per uploaded object. `file_id` is what gd:<id> refers to.
create table private.drive_files (
  file_id text primary key check (file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  object_key text not null unique references private.r2_uploads (object_key) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  content_type text not null check (content_type in ('image/webp', 'image/jpeg', 'image/png', 'image/gif')),
  created_at timestamptz not null default now()
);
alter table private.drive_files enable row level security;
revoke all on private.drive_files from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Shared hourly quota: Storage, R2 and Drive uploads count together (admins exempt)
-- ---------------------------------------------------------------------------

-- Volatile on purpose: it takes a transaction-scoped advisory lock per user before counting, so
-- concurrent uploads (Storage inserts through the policy, R2 or Drive reservations through the RPC)
-- serialise on the count and cannot overshoot the limit. The lock is released at commit.
create or replace function private.upload_quota_left() returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if private.is_admin() then return true; end if;
  perform pg_advisory_xact_lock(hashtext('image-quota:' || (select auth.uid())::text));
  return (
    (select count(*) from storage.objects
      where bucket_id = 'post-images'
        and split_part(name, '/', 1) = (select auth.uid())::text
        and created_at > now() - interval '1 hour')
    + (select count(*) from private.r2_uploads
      where author_id = (select auth.uid())
        and created_at > now() - interval '1 hour')) < 30;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs for the Pages Functions (called with the uploader's token, or anon for reads)
-- ---------------------------------------------------------------------------

-- Reserves an object key (R2 or Drive) for the caller. Raises 42501 (suspended), 22023 (key not in
-- the caller's folder or wrong shape) or P0429 (hourly quota used up).
create function public.reserve_image_upload(p_key text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_active() then
    raise exception 'account suspended' using errcode = '42501';
  end if;
  if p_key !~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.(webp|jpg|png|gif)$') then
    raise exception 'image key must be inside the caller''s folder' using errcode = '22023';
  end if;
  if not private.upload_quota_left() then
    raise exception 'too many image uploads, try again later' using errcode = 'P0429';
  end if;
  insert into private.r2_uploads (object_key, author_id) values (p_key, (select auth.uid()));
end;
$$;

-- Records the Drive file of a reserved upload that has no file yet. The Pages Function calls it only
-- after it has checked, on Drive, that the file is named after this key and owned by the caller, and
-- removes the file again if this call fails. Raises 42501 for keys the caller did not reserve, 22023
-- when the content type does not match the key's extension, 23505 when the file or key is recorded.
create function public.record_drive_file(p_key text, p_file_id text, p_content_type text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ext text := lower(substring(p_key from '[.]([a-z]+)$'));
begin
  if not exists (select 1 from private.r2_uploads
                 where object_key = p_key and author_id = (select auth.uid())) then
    raise exception 'not your upload' using errcode = '42501';
  end if;
  if p_content_type is distinct from (case when ext = 'jpg' then 'image/jpeg' else 'image/' || ext end) then
    raise exception 'content type does not match the key' using errcode = '22023';
  end if;
  insert into private.drive_files (file_id, object_key, author_id, content_type)
  values (p_file_id, p_key, (select auth.uid()), p_content_type);
end;
$$;

-- Content type of a Drive file the app recorded, or no row. Used by GET /img/gd/<id>; it reveals
-- nothing about files that were not uploaded through the app.
create function public.drive_file_info(p_file_id text) returns table (content_type text)
language sql stable security definer set search_path = ''
as $$
  select f.content_type from private.drive_files f
  where f.file_id = p_file_id and p_file_id ~ '^[A-Za-z0-9_-]{10,200}$'
$$;

revoke execute on function public.reserve_image_upload(text) from public, anon;
revoke execute on function public.record_drive_file(text, text, text) from public, anon;
revoke execute on function public.drive_file_info(text) from public;
grant execute on function public.reserve_image_upload(text) to authenticated;
grant execute on function public.record_drive_file(text, text, text) to authenticated;
grant execute on function public.drive_file_info(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- References in covers and avatars (see README, Image storage)
-- ---------------------------------------------------------------------------
-- A cover keeps the pattern-only check it has always had (legacy parity): an admin may replace the
-- cover of another author's post, so a cover is not tied to its author's folder. Accepted: a Supabase
-- path, `r2:<user id>/<uuid>.<ext>`, or `gd:<file id>`.
-- An avatar must sit in its owner's folder (Supabase and R2 forms), and a Drive avatar must be a file
-- the same user uploaded (trigger below, because a CHECK cannot read another table).

-- Constraint names come from Postgres' naming of inline checks, so the existing ones are found by text.
do $$
declare
  target record;
begin
  for target in
    select conrelid::regclass::text as tbl, conname
    from pg_constraint
    where contype = 'c'
      and conrelid in ('public.posts'::regclass, 'public.profiles'::regclass)
      and (pg_get_constraintdef(oid) like '%cover_image_path%' or pg_get_constraintdef(oid) like '%avatar_path%')
  loop
    execute format('alter table %s drop constraint %I', target.tbl, target.conname);
  end loop;
end;
$$;

alter table public.posts add constraint posts_cover_image_path_check check (
  cover_image_path ~ '^([0-9a-f-]{36}/)?[0-9a-f-]{36}\.(webp|jpg|png|gif)$'
  or cover_image_path ~ '^r2:[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$'
  or cover_image_path ~ '^gd:[A-Za-z0-9_-]{10,200}$');

alter table public.profiles add constraint profiles_avatar_path_check check (
  (avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$'
    and split_part(avatar_path, '/', 1) = id::text)
  or (avatar_path ~ '^r2:[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$'
    and substr(avatar_path, 4, 36) = id::text)
  or avatar_path ~ '^gd:[A-Za-z0-9_-]{10,200}$');

create function private.check_drive_avatar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.avatar_path like 'gd:%' and not exists (
    select 1 from private.drive_files
    where file_id = substr(new.avatar_path, 4) and author_id = new.id) then
    raise exception 'a Drive avatar must be a file you uploaded' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger profiles_drive_avatar before insert or update of avatar_path on public.profiles
  for each row execute function private.check_drive_avatar();
