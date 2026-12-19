-- No Brand Baseball backend: remote assessments (video) + messages.
-- Run this once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to re-run.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles: one row per auth user. Pitchers carry their roster id; coaches have role 'coach'.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  pitcher_id   text unique,
  role         text not null default 'pitcher' check (role in ('pitcher', 'coach')),
  display_name text,
  created_at   timestamptz not null default now()
);

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'coach');
$$;

create or replace function public.my_pitcher_id() returns text
language sql stable security definer set search_path = public as $$
  select pitcher_id from public.profiles where user_id = auth.uid();
$$;

-- Create the profile automatically when a user is created (metadata comes from the provisioning script).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, pitcher_id, role, display_name)
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'pitcher_id', ''),
    coalesce(nullif(new.raw_user_meta_data->>'role', ''), 'pitcher'),
    coalesce(new.raw_user_meta_data->>'display_name', new.email)
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Assessments: one row per uploaded video.
-- ---------------------------------------------------------------------------
create table if not exists public.assessments (
  id           uuid primary key default gen_random_uuid(),
  pitcher_id   text not null,
  user_id      uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  note         text,
  size_bytes   bigint,
  content_type text,
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz,
  coach_note   text
);
create index if not exists assessments_pitcher_idx on public.assessments (pitcher_id, created_at desc);
-- Added later: who filmed it (a coach can record in person) and when the coaches were emailed about it.
alter table public.assessments add column if not exists uploaded_by_role text not null default 'pitcher'
  check (uploaded_by_role in ('pitcher', 'coach'));
alter table public.assessments add column if not exists uploaded_by_name text;
alter table public.assessments add column if not exists notified_at timestamptz;

-- ---------------------------------------------------------------------------
-- Messages: one thread per pitcher, shared with all coaches.
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  pitcher_id      text not null,
  sender_user_id  uuid not null references auth.users(id) on delete cascade,
  sender_role     text not null check (sender_role in ('pitcher', 'coach')),
  sender_name     text,
  body            text not null check (length(body) between 1 and 4000),
  created_at      timestamptz not null default now(),
  read_by_coach   boolean not null default false,
  read_by_pitcher boolean not null default false
);
create index if not exists messages_pitcher_idx on public.messages (pitcher_id, created_at);
alter table public.messages add column if not exists notified_at timestamptz;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.assessments enable row level security;
alter table public.messages    enable row level security;

drop policy if exists "profiles: read own or coach reads all" on public.profiles;
create policy "profiles: read own or coach reads all" on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.is_coach());

drop policy if exists "assessments: pitcher reads own, coach reads all" on public.assessments;
create policy "assessments: pitcher reads own, coach reads all" on public.assessments
  for select to authenticated using (pitcher_id = public.my_pitcher_id() or public.is_coach());

drop policy if exists "assessments: pitcher inserts own" on public.assessments;
create policy "assessments: pitcher inserts own" on public.assessments
  for insert to authenticated with check (pitcher_id = public.my_pitcher_id() and user_id = auth.uid());

drop policy if exists "assessments: coach updates review" on public.assessments;
create policy "assessments: coach updates review" on public.assessments
  for update to authenticated using (public.is_coach()) with check (public.is_coach());

drop policy if exists "messages: pitcher reads own thread, coach reads all" on public.messages;
create policy "messages: pitcher reads own thread, coach reads all" on public.messages
  for select to authenticated using (pitcher_id = public.my_pitcher_id() or public.is_coach());

drop policy if exists "messages: pitcher posts to own thread" on public.messages;
create policy "messages: pitcher posts to own thread" on public.messages
  for insert to authenticated
  with check (
    sender_user_id = auth.uid()
    and (
      (sender_role = 'pitcher' and pitcher_id = public.my_pitcher_id())
      or (sender_role = 'coach' and public.is_coach())
    )
  );

drop policy if exists "messages: mark read" on public.messages;
create policy "messages: mark read" on public.messages
  for update to authenticated
  using (pitcher_id = public.my_pitcher_id() or public.is_coach())
  with check (pitcher_id = public.my_pitcher_id() or public.is_coach());

-- ---------------------------------------------------------------------------
-- Storage: private bucket, one folder per pitcher id.
-- NOTE: the bucket limit below must not exceed the project's global upload limit
-- (Pro plan, 500 MB. To change it: raise it under Storage -> Settings, then set the byte count here
-- and maxVideoMB in www/config.js to match, and re-run this file).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assessments', 'assessments', false, 524288000,
  array['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp', 'video/x-matroska']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "assessments bucket: pitcher uploads to own folder" on storage.objects;
create policy "assessments bucket: pitcher uploads to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'assessments' and (storage.foldername(name))[1] = public.my_pitcher_id());

drop policy if exists "assessments bucket: pitcher reads own, coach reads all" on storage.objects;
create policy "assessments bucket: pitcher reads own, coach reads all" on storage.objects
  for select to authenticated
  using (bucket_id = 'assessments' and ((storage.foldername(name))[1] = public.my_pitcher_id() or public.is_coach()));

-- ---------------------------------------------------------------------------
-- Execution Lab: glove reads (where the catcher set up, per pitch) and camera
-- calibrations (plate feet -> picture fractions, per park and angle).
-- Coaches write both; a pitcher reads his own glove reads; everyone signed in
-- reads the cameras.
-- ---------------------------------------------------------------------------
create table if not exists public.execution_glove_reads (
  pitcher_id text not null,
  play_id    text not null,
  x          double precision not null,
  z          double precision not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (pitcher_id, play_id)
);

create table if not exists public.execution_cameras (
  park       text not null,
  angle      text not null,
  u0         double precision not null,
  ax         double precision not null,
  v0         double precision not null,
  az         double precision not null,
  taps       jsonb,
  zone       jsonb,
  note       text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (park, angle)
);

alter table public.execution_glove_reads enable row level security;
alter table public.execution_cameras     enable row level security;

drop policy if exists "glove reads: pitcher reads own, coach reads all" on public.execution_glove_reads;
create policy "glove reads: pitcher reads own, coach reads all" on public.execution_glove_reads
  for select to authenticated using (pitcher_id = public.my_pitcher_id() or public.is_coach());

drop policy if exists "glove reads: coach writes" on public.execution_glove_reads;
create policy "glove reads: coach writes" on public.execution_glove_reads
  for all to authenticated using (public.is_coach()) with check (public.is_coach());

drop policy if exists "cameras: signed in reads" on public.execution_cameras;
create policy "cameras: signed in reads" on public.execution_cameras
  for select to authenticated using (true);

drop policy if exists "cameras: coach writes" on public.execution_cameras;
create policy "cameras: coach writes" on public.execution_cameras
  for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- ---------------------------------------------------------------------------
-- Execution Lab, bullpens: events from the live radar feed, written by the
-- radar-feed edge function (service role) and read by coaches on the bullpen
-- page. The payload is the vendor's message as sent, which includes velocity:
-- coaches only, never a pitcher.
-- ---------------------------------------------------------------------------
create table if not exists public.execution_feed_events (
  event_id    text primary key,
  received_at timestamptz not null default now(),
  event_type  text,
  kind        text not null,
  session_id  text,
  play_id     text,
  payload     jsonb not null
);
create index if not exists execution_feed_events_received on public.execution_feed_events (received_at);

alter table public.execution_feed_events enable row level security;

drop policy if exists "feed events: coach reads" on public.execution_feed_events;
create policy "feed events: coach reads" on public.execution_feed_events
  for select to authenticated using (public.is_coach());

-- ---------------------------------------------------------------------------
-- Coach overview: unread counts per pitcher, computed server-side (coaches only).
-- ---------------------------------------------------------------------------
-- Dropped first so this file stays safe to re-run: a later section replaces this function with one that returns an
-- extra column, and "create or replace" cannot change a return type back.
drop function if exists public.coach_overview();
create or replace function public.coach_overview()
returns table (pitcher_id text, new_assessments bigint, unread_messages bigint, last_activity timestamptz)
language sql stable security definer set search_path = public as $$
  select p.pitcher_id,
         coalesce((select count(*) from public.assessments a where a.pitcher_id = p.pitcher_id and a.reviewed_at is null and a.uploaded_by_role = 'pitcher'), 0),
         coalesce((select count(*) from public.messages m where m.pitcher_id = p.pitcher_id and m.sender_role = 'pitcher' and not m.read_by_coach), 0),
         greatest(
           (select max(created_at) from public.assessments a where a.pitcher_id = p.pitcher_id),
           (select max(created_at) from public.messages m where m.pitcher_id = p.pitcher_id)
         )
  from (select distinct pitcher_id from public.assessments
        union select distinct pitcher_id from public.messages) p
  where public.is_coach();
$$;

-- ---------------------------------------------------------------------------
-- Coaches record assessments in person (added 2026-11-17).
-- A coach can film a pitcher on the coach's own phone and upload it to that pitcher's folder.
-- ---------------------------------------------------------------------------

drop policy if exists "assessments: pitcher inserts own" on public.assessments;
create policy "assessments: pitcher inserts own" on public.assessments
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      (uploaded_by_role = 'pitcher' and pitcher_id = public.my_pitcher_id())
      or (uploaded_by_role = 'coach' and public.is_coach())
    )
  );

drop policy if exists "assessments bucket: pitcher uploads to own folder" on storage.objects;
create policy "assessments bucket: pitcher uploads to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'assessments' and ((storage.foldername(name))[1] = public.my_pitcher_id() or public.is_coach()));

-- ---------------------------------------------------------------------------
-- Coach email alerts (tools/notify_coaches.mjs, run by the notify-coaches workflow).
-- notified_at is stamped once an email about the row has gone out.
-- ---------------------------------------------------------------------------
create index if not exists assessments_unnotified_idx on public.assessments (created_at) where notified_at is null;
create index if not exists messages_unnotified_idx    on public.messages (created_at) where notified_at is null;

-- ---------------------------------------------------------------------------
-- Push notification devices (added 2026-11-17). One row per phone; the app upserts the APNs token after sign-in
-- and deletes it on sign-out. supabase/functions/push sends to these (see supabase/push_webhook.sql).
-- ---------------------------------------------------------------------------
create table if not exists public.devices (
  token      text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  platform   text not null default 'ios',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists devices_user_idx on public.devices (user_id);
alter table public.devices enable row level security;
drop policy if exists "devices: own rows" on public.devices;
create policy "devices: own rows" on public.devices
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A phone keeps one token no matter who signs in on it (added 2026-12-18). If the last login on the phone did
-- not get to delete its row (session expired, app removed, signed out offline), the row still belongs to that
-- user, and the next login's upsert was refused (403), so that person got no notifications. Before an insert,
-- drop a row for the same token that belongs to someone else, so the phone moves to whoever is signed in now.
create or replace function public.devices_take_over() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.devices where token = new.token and user_id <> new.user_id;
  return new;
end;
$$;
drop trigger if exists devices_take_over on public.devices;
create trigger devices_take_over before insert on public.devices
  for each row execute function public.devices_take_over();

-- ---------------------------------------------------------------------------
-- Players added from the coach view (added 2026-12-19). www/roster.js stays the main list; the app adds these
-- rows to it, and a roster entry with the same id replaces the row. Anyone can read it (the roster itself is a
-- public file and the sign-in screen needs the names before anyone is signed in). Rows are written only by
-- supabase/functions/add-player, which checks the caller is a coach and creates the login.
-- ---------------------------------------------------------------------------
create table if not exists public.players (
  id         text primary key,
  first      text not null,
  last       text not null,
  org        text not null default '',
  level      text not null default '',
  role       text not null default '',
  hand       text not null default '',
  reports    jsonb not null default '[]'::jsonb,
  added_by   uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.players enable row level security;
drop policy if exists "players: anyone can read" on public.players;
create policy "players: anyone can read" on public.players
  for select to anon, authenticated using (true);
grant select on public.players to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Last sign-in on the coach list (added 2026-11-22).
-- auth.users.last_sign_in_at only moves on a password sign-in, and the app keeps a session for weeks,
-- so the app also stamps the profile each time it opens with a live session (touch_profile). The
-- overview reports the later of the two, and now lists every pitcher with a profile, active or not.
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.touch_profile() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_seen_at = now() where user_id = auth.uid();
$$;

drop function if exists public.coach_overview();
create function public.coach_overview()
returns table (pitcher_id text, new_assessments bigint, unread_messages bigint, last_activity timestamptz, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  select pr.pitcher_id,
         coalesce((select count(*) from public.assessments a where a.pitcher_id = pr.pitcher_id and a.reviewed_at is null and a.uploaded_by_role = 'pitcher'), 0),
         coalesce((select count(*) from public.messages m where m.pitcher_id = pr.pitcher_id and m.sender_role = 'pitcher' and not m.read_by_coach), 0),
         greatest(
           (select max(created_at) from public.assessments a where a.pitcher_id = pr.pitcher_id),
           (select max(created_at) from public.messages m where m.pitcher_id = pr.pitcher_id)
         ),
         greatest(pr.last_seen_at, u.last_sign_in_at)
  from public.profiles pr
  left join auth.users u on u.id = pr.user_id
  where pr.pitcher_id is not null and public.is_coach();
$$;

-- ---------------------------------------------------------------------------
-- Throwing programs (added 2026-12-07). A coach uploads a PDF for one pitcher from that pitcher's coach
-- page; it shows on the pitcher's own page as a card. Coaches write, a pitcher reads only his own.
-- Private bucket, one folder per pitcher id, PDF only.
-- ---------------------------------------------------------------------------
create table if not exists public.programs (
  id               uuid primary key default gen_random_uuid(),
  pitcher_id       text not null,
  title            text not null check (length(title) between 1 and 200),
  storage_path     text not null,
  size_bytes       bigint,
  uploaded_by      uuid not null references auth.users(id) on delete cascade,
  uploaded_by_name text,
  created_at       timestamptz not null default now()
);
create index if not exists programs_pitcher_idx on public.programs (pitcher_id, created_at desc);

alter table public.programs enable row level security;

drop policy if exists "programs: pitcher reads own, coach reads all" on public.programs;
create policy "programs: pitcher reads own, coach reads all" on public.programs
  for select to authenticated using (pitcher_id = public.my_pitcher_id() or public.is_coach());

drop policy if exists "programs: coach adds" on public.programs;
create policy "programs: coach adds" on public.programs
  for insert to authenticated with check (public.is_coach() and uploaded_by = auth.uid());

drop policy if exists "programs: coach removes" on public.programs;
create policy "programs: coach removes" on public.programs
  for delete to authenticated using (public.is_coach());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('programs', 'programs', false, 26214400, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "programs bucket: coach uploads" on storage.objects;
create policy "programs bucket: coach uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'programs' and public.is_coach());

drop policy if exists "programs bucket: pitcher reads own, coach reads all" on storage.objects;
create policy "programs bucket: pitcher reads own, coach reads all" on storage.objects
  for select to authenticated
  using (bucket_id = 'programs' and ((storage.foldername(name))[1] = public.my_pitcher_id() or public.is_coach()));

drop policy if exists "programs bucket: coach removes" on storage.objects;
create policy "programs bucket: coach removes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'programs' and public.is_coach());

-- ---------------------------------------------------------------------------
-- Item opens (added 2026-12-10). One row per pitcher per item on his page (a report card or a throwing
-- program): when he last opened it and how many times. The app calls log_report_open when a signed-in
-- pitcher opens an item; a coach opening the same item is never counted. Coaches read all rows and see
-- "Opened ..." on the pitcher's coach page; a pitcher can read only his own.
-- ---------------------------------------------------------------------------
create table if not exists public.report_opens (
  pitcher_id      text not null,
  report_id       text not null check (length(report_id) between 1 and 200),
  title           text,
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  open_count      integer not null default 1,
  primary key (pitcher_id, report_id)
);

alter table public.report_opens enable row level security;

drop policy if exists "report opens: pitcher reads own, coach reads all" on public.report_opens;
create policy "report opens: pitcher reads own, coach reads all" on public.report_opens
  for select to authenticated using (pitcher_id = public.my_pitcher_id() or public.is_coach());

-- Writes go through this function only, so a pitcher can stamp nothing but his own rows and only with the server's clock.
create or replace function public.log_report_open(p_report_id text, p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := public.my_pitcher_id();
begin
  if pid is null or public.is_coach() or p_report_id is null or length(p_report_id) not between 1 and 200 then return; end if;
  insert into public.report_opens (pitcher_id, report_id, title)
  values (pid, p_report_id, left(p_title, 200))
  on conflict (pitcher_id, report_id) do update
    set last_opened_at = now(),
        open_count = public.report_opens.open_count + 1,
        title = coalesce(excluded.title, public.report_opens.title);
end $$;
revoke all on function public.log_report_open(text, text) from public, anon;
grant execute on function public.log_report_open(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Drills (added 2026-12-17). Each drill on the pitcher's page has a demo video and its own upload. The list
-- (name, cues, file name) lives in www/roster.js under "drills"; the demo files live in this private bucket,
-- readable by anyone signed in and added from the dashboard only. Uploads carry the drill they are for.
-- ---------------------------------------------------------------------------
alter table public.assessments add column if not exists drill_id text;
alter table public.assessments add column if not exists drill_title text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drills', 'drills', false, 209715200, array['video/mp4', 'video/quicktime'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "drills bucket: signed in watches" on storage.objects;
create policy "drills bucket: signed in watches" on storage.objects
  for select to authenticated using (bucket_id = 'drills');
