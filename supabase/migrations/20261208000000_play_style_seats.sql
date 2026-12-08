-- =====================================================================
-- Feedback เล่นจริง (8 ธ.ค. 2026)
--   1. รูปแบบการเล่น settings.playStyle
--        'REMOTE'    (ค่าเริ่มต้น) เครื่องใครเครื่องมัน: สุ่มลำดับถามทุกตา + ปุ่ม "ถามแล้ว" (เหมือนเดิม)
--        'IN_PERSON' นั่งต่อหน้ากัน: Host ลากเรียงลำดับถามเอง (rooms.seat_order) ไม่มีปุ่ม "ถามแล้ว"
--   2. เล่นได้สูงสุด 15 คน (เดิม 10) — Insider ยังสูงสุด 2 คน
--
-- seat_order อาจไม่ครบ/มีคนที่ออกไปแล้ว — client กรองคนที่ไม่อยู่ และต่อท้ายคนที่ยังไม่ถูกเรียง
-- ต้องตรงกับ MAX_PLAYERS / GameSettings ใน src/types/game.ts
-- รันใน Supabase SQL Editor หลัง 20261203020000_master_no_vote.sql
-- =====================================================================

alter table public.rooms
  add column if not exists seat_order uuid[] not null default '{}';  -- ลำดับถามที่ Host เรียง (โหมดต่อหน้า)

alter table public.rooms alter column settings set default '{
  "guessingTimeSec": 300,
  "timeoutVotingSec": 120,
  "insiderCount": 1,
  "hideInsiderCount": false,
  "manualStartTimer": false,
  "playStyle": "REMOTE",
  "selectedCategories": ["objects","food","places","animals"],
  "language": "th"
}'::jsonb;

update public.rooms
set settings = settings || '{"playStyle": "REMOTE"}'::jsonb
where not settings ? 'playStyle';

-- ตั้งค่า: รับ playStyle เพิ่ม (นอกนั้นเหมือน 20261202000000_timeout_vote.sql)
create or replace function public.update_settings(p_room_id uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
  v_new  jsonb;
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'BAD_PHASE'; end if;

  v_new := '{"timeoutVotingSec": 120, "playStyle": "REMOTE"}'::jsonb || v_room.settings || coalesce(p_settings, '{}'::jsonb);

  if jsonb_typeof(v_new->'guessingTimeSec') is distinct from 'number'
     or jsonb_typeof(v_new->'timeoutVotingSec') is distinct from 'number'
     or jsonb_typeof(v_new->'insiderCount') is distinct from 'number'
     or jsonb_typeof(v_new->'hideInsiderCount') is distinct from 'boolean'
     or jsonb_typeof(v_new->'manualStartTimer') is distinct from 'boolean'
     or jsonb_typeof(v_new->'selectedCategories') is distinct from 'array'
     or coalesce(v_new->>'language', '') not in ('th','en')
     or coalesce(v_new->>'playStyle', '') not in ('REMOTE','IN_PERSON')
  then
    raise exception 'SETTINGS_INVALID';
  end if;
  if (v_new->>'guessingTimeSec')::numeric not between 60 and 900
     or (v_new->>'timeoutVotingSec')::numeric not between 30 and 600
     or (v_new->>'insiderCount')::numeric not in (1, 2)
     or jsonb_array_length(v_new->'selectedCategories') = 0
  then
    raise exception 'SETTINGS_INVALID';
  end if;

  update public.rooms set settings = jsonb_build_object(
    'guessingTimeSec',    (v_new->>'guessingTimeSec')::int,
    'timeoutVotingSec',   (v_new->>'timeoutVotingSec')::int,
    'insiderCount',       (v_new->>'insiderCount')::int,
    'hideInsiderCount',   v_new->'hideInsiderCount',
    'manualStartTimer',   v_new->'manualStartTimer',
    'playStyle',          v_new->'playStyle',
    'selectedCategories', v_new->'selectedCategories',
    'language',           v_new->'language'
  )
  where id = p_room_id;
end;
$$;

-- Host เรียงลำดับถาม (โหมดต่อหน้า) — ได้ทุกช่วงยกเว้นระหว่างทายคำ/โหวต
create or replace function public.set_seat_order(p_room_id uuid, p_order uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('LOBBY','WORD_SELECT','RESULT') then raise exception 'BAD_PHASE'; end if;
  if p_order is null
     or cardinality(p_order) > 15
     or (select count(distinct u) from unnest(p_order) u) <> cardinality(p_order)
     or exists (
       select 1 from unnest(p_order) u
       where not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = u)
     )
  then
    raise exception 'INVALID_TARGET';
  end if;

  update public.rooms set seat_order = p_order where id = p_room_id;
end;
$$;

-- เข้าห้อง: เต็มที่ 15 คน (นอกนั้นเหมือน 20261203000000_ten_players.sql)
create or replace function public.join_room(p_code text, p_nickname text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_nick text := private.clean_nickname(p_nickname);
  v_room public.rooms;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;

  select * into v_room from public.rooms
  where code = upper(btrim(p_code)) and phase <> 'CLOSED'
  for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  if exists (
    select 1 from public.room_players p
    where p.room_id = v_room.id and p.user_uid <> v_uid and lower(p.nickname) = lower(v_nick)
  ) then
    raise exception 'NICKNAME_TAKEN';
  end if;

  if exists (select 1 from public.room_players where room_id = v_room.id and user_uid = v_uid) then
    update public.room_players set nickname = v_nick
    where room_id = v_room.id and user_uid = v_uid;
    return v_room.id;
  end if;

  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'ROUND_IN_PROGRESS'; end if;
  if (select count(*) from public.room_players where room_id = v_room.id) >= 15 then
    raise exception 'ROOM_FULL';
  end if;

  insert into public.room_players (room_id, user_uid, nickname)
  values (v_room.id, v_uid, v_nick);

  update public.rooms
  set master_queue = case when cardinality(master_queue) > 0
                          then array_append(master_queue, v_uid)
                          else master_queue end
  where id = v_room.id;

  return v_room.id;
end;
$$;

revoke execute on function public.set_seat_order(uuid, uuid[]) from public, anon;
grant  execute on function public.set_seat_order(uuid, uuid[]) to authenticated;
