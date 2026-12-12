-- Image storage: the upload_target setting (RLS), the upload RPCs for R2 and Drive, the shared quota,
-- the drive_file_info lookup for GET /img/gd/<id>, and the references accepted in covers and avatars.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'admin@test.local'),
  ('22222222-2222-4222-8222-222222222222', 'writer@test.local'),
  ('55555555-5555-4555-8555-555555555555', 'banned@test.local');
insert into private.site_admins (user_id) values ('11111111-1111-4111-8111-111111111111');
insert into private.suspended_users (user_id) values ('55555555-5555-4555-8555-555555555555');

-- Setting: readable by anyone, the default is Supabase.
select set_config('role', 'anon', true);
select results_eq($$select value from public.site_settings where key = 'upload_target'$$,
  $$values ('supabase'::text)$$, 'the default upload target is supabase and anon can read it');
select throws_ok($$update public.site_settings set value = 'r2' where key = 'upload_target'$$, '42501', null,
  'anon cannot change the upload target');

-- Setting: an author reads it, but RLS keeps them from changing it.
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select lives_ok($$update public.site_settings set value = 'drive' where key = 'upload_target'$$,
  'an author update runs but RLS filters the row out');
select results_eq($$select value from public.site_settings where key = 'upload_target'$$,
  $$values ('supabase'::text)$$, 'the author update changed nothing');
select throws_ok($$insert into public.site_settings (key, value) values ('other', 'x')$$, '42501', null,
  'an author cannot add settings');

-- Setting: admins switch among the three targets; anything else is refused.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select lives_ok($$update public.site_settings set value = 'r2' where key = 'upload_target'$$, 'an admin switches the target to r2');
select lives_ok($$update public.site_settings set value = 'drive' where key = 'upload_target'$$, 'an admin switches the target to drive');
select throws_ok($$update public.site_settings set value = 'ftp' where key = 'upload_target'$$, '23514', null,
  'unknown upload targets are rejected');
select lives_ok($$update public.site_settings set value = 'supabase' where key = 'upload_target'$$, 'an admin switches the target back');

-- Uploads: the caller reserves keys in their own folder only.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select lives_ok($$select public.reserve_image_upload('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp')$$,
  'an author reserves a key in their own folder');
select throws_ok($$select public.reserve_image_upload('11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e7a.webp')$$,
  '22023', null, 'an author cannot reserve a key in another folder');
select throws_ok($$select count(*) from private.r2_uploads$$, '42501', null, 'clients cannot read the upload log');
select is((select provolatile::text from pg_proc where proname = 'upload_quota_left' and pronamespace = 'private'::regnamespace), 'v',
  'the quota check is volatile, so it can take the per-user lock');
select lives_ok($$select public.reserve_image_upload('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e71.webp')$$,
  'a reservation takes the per-user quota lock');
select is((select count(*) from pg_locks where locktype = 'advisory' and granted)::int, 1,
  'the lock is held until the reservation transaction ends');
select lives_ok($$select public.record_drive_file('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', 'drivefile001', 'image/webp')$$,
  'an author records the Drive file of their own reserved upload');
select throws_ok($$select public.record_drive_file('11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', 'drivefile999', 'image/webp')$$,
  '42501', null, 'an author cannot record a file for a key they did not reserve');
select throws_ok($$select public.record_drive_file('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e71.webp', 'drivefile777', 'image/png')$$,
  '22023', null, 'a Drive file recorded with another content type than its key is refused');
select throws_ok($$select public.record_drive_file('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e71.webp', 'drivefile001', 'image/webp')$$,
  '23505', null, 'a Drive file id that is already recorded cannot be claimed again');

-- The public lookup for /img/gd/<id>: known ids answer with their type; unknown or malformed ids answer nothing.
select set_config('role', 'anon', true);
select results_eq($$select content_type from public.drive_file_info('drivefile001')$$,
  $$values ('image/webp'::text)$$, 'anon looks up a recorded Drive file and gets its content type');
select is((select count(*) from public.drive_file_info('drivefile404'))::int, 0, 'anon gets nothing for an unknown Drive id');
select is((select count(*) from public.drive_file_info('../../etc'))::int, 0, 'anon gets nothing for a malformed Drive id');
select throws_ok($$select count(*) from private.drive_files$$, '42501', null, 'anon cannot read the Drive file table');

-- Shared quota: the author already has one upload; 29 more fill the hour (30 in all), Storage or R2 or Drive alike.
reset role;
insert into private.r2_uploads (object_key, author_id)
select '22222222-2222-4222-8222-222222222222/' || lpad(n::text, 8, '0') || '-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', '22222222-2222-4222-8222-222222222222'
from generate_series(1, 29) as n;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select throws_ok($$select public.reserve_image_upload('22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e8b.webp')$$,
  'P0429', null, 'the 31st upload in an hour is refused across R2, Drive and Storage');

-- Admins are exempt; suspended accounts cannot reserve at all.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select lives_ok($$select public.reserve_image_upload('11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e9c.webp')$$,
  'admins are exempt from the hourly quota');
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
select throws_ok($$select public.reserve_image_upload('55555555-5555-4555-8555-555555555555/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp')$$,
  '42501', null, 'a suspended account cannot reserve an upload');

-- Keys must match the shape the table enforces (checked as the owner, since clients have no access).
reset role;
select throws_ok($$insert into private.r2_uploads (object_key, author_id)
  values ('11111111-1111-4111-8111-111111111111/../evil.html', '11111111-1111-4111-8111-111111111111')$$,
  '23514', null, 'object keys with path tricks are rejected by the table');

-- Covers: pattern-only (legacy parity). A writer's post takes an r2 and a gd cover; malformed ones fail.
insert into auth.users (id, email) values ('33333333-3333-4333-8333-333333333333', 'other@test.local');
insert into private.r2_uploads (object_key, author_id) values
  ('33333333-3333-4333-8333-333333333333/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', '33333333-3333-4333-8333-333333333333');
insert into private.r2_uploads (object_key, author_id) values
  ('11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', '11111111-1111-4111-8111-111111111111');
insert into private.drive_files (file_id, object_key, author_id, content_type) values
  ('adminfile0001', '11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp', '11111111-1111-4111-8111-111111111111', 'image/webp');
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select lives_ok($$insert into public.posts (id, title, content, status, author_id, cover_image_path)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'R2 cover', 'x', 'draft', '22222222-2222-4222-8222-222222222222',
          'r2:22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp')$$,
  'an author saves a post with an r2 cover');
select lives_ok($$update public.posts set cover_image_path = 'gd:drivefile001' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  'an author saves a post with a Drive cover');
select throws_ok($$update public.posts set cover_image_path = 'gd:../x'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$, '23514', null, 'a Drive cover with a path trick is refused');
select throws_ok($$update public.posts set cover_image_path = 'r2:../x'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$, '23514', null, 'an r2 cover with a path trick is refused');
select throws_ok($$update public.posts set cover_image_path = 'r2:22222222-2222-4222-8222-222222222222/0B8C1A8E-1B8F-4C1A-9D1E-7A2B3C4D5E6F.webp'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$, '23514', null, 'an r2 cover with uppercase characters is refused');

-- Avatars: an r2 avatar must be in the owner's folder; a Drive avatar must be a file the same user uploaded.
select lives_ok($$update public.profiles set avatar_path = 'r2:22222222-2222-4222-8222-222222222222/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.png'
  where id = '22222222-2222-4222-8222-222222222222'$$, 'an author saves an r2 avatar in their own folder');
select throws_ok($$update public.profiles set avatar_path = 'r2:11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.png'
  where id = '22222222-2222-4222-8222-222222222222'$$, '23514', null, 'an r2 avatar in another folder is refused');
select throws_ok($$update public.profiles set avatar_path = 'r2:22222222-2222-4222-8222-222222222222/../0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.png'
  where id = '22222222-2222-4222-8222-222222222222'$$, '23514', null, 'an r2 avatar with a path trick is refused');
select lives_ok($$update public.profiles set avatar_path = 'gd:drivefile001'
  where id = '22222222-2222-4222-8222-222222222222'$$, 'an author sets a Drive avatar they uploaded');
select throws_ok($$update public.profiles set avatar_path = 'gd:adminfile0001'
  where id = '22222222-2222-4222-8222-222222222222'$$, '23514', null, 'a Drive avatar uploaded by someone else is refused');
select throws_ok($$update public.profiles set avatar_path = 'gd:neverrecorded1'
  where id = '22222222-2222-4222-8222-222222222222'$$, '23514', null, 'a Drive avatar that was never recorded is refused');
select throws_ok($$update public.profiles set avatar_path = 'gd:../x'
  where id = '22222222-2222-4222-8222-222222222222'$$, '23514', null, 'a Drive avatar with a path trick is refused');

-- Only the author edits a post (decision D38): an admin's update of another author's post changes nothing.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select lives_ok($$update public.posts set cover_image_path = 'r2:11111111-1111-4111-8111-111111111111/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.webp'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$, 'an admin update of another author''s post runs');
reset role;
select results_eq($$select cover_image_path from public.posts where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  $$values ('gd:drivefile001'::text)$$, 'the post keeps its cover (only the author edits, D38)');

select * from finish();
rollback;
