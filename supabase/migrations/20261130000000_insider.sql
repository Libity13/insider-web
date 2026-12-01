-- =====================================================================
-- Insider (จอมบงการ) — Supabase migration
--
-- กติกาที่ระบบบังคับ:
--   * Host (คนสร้างห้อง) = ผู้เล่นธรรมดา + สิทธิ์จัดการห้อง  → ไม่เห็นคำ
--   * Master สุ่มหมุนเวียนทุกตา (ครบทุกคนก่อนค่อยวนรอบใหม่)
--   * เห็นคำได้เฉพาะ Master และ Insider ของตานั้น
--   * เลิกเล่น → Host ยุบห้อง (disband_room)
--
-- Phase:  LOBBY → WORD_SELECT → GUESSING → VOTING → RESULT → (start_round อีกตา)
--                                    └─ หมดเวลา → RESULT (NOT_GUESSED)
--         ยุบห้อง → CLOSED
--
-- ทุกการเขียนข้อมูลทำผ่าน RPC (security definer) เท่านั้น
-- client มีสิทธิ์แค่ SELECT ตาม RLS
-- error message เป็นรหัสภาษาอังกฤษ (เช่น NOT_HOST) ให้ client map เป็นข้อความตาม locale
-- =====================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table public.rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text not null,
  host_uid         uuid not null,
  phase            text not null default 'LOBBY'
                   check (phase in ('LOBBY','WORD_SELECT','GUESSING','VOTING','RESULT','CLOSED')),
  settings         jsonb not null default '{
                     "guessingTimeSec": 300,
                     "insiderCount": 1,
                     "hideInsiderCount": false,
                     "manualStartTimer": false,
                     "selectedCategories": ["objects","food","places","animals"],
                     "language": "th"
                   }'::jsonb,
  round_no         int not null default 0,
  master_uid       uuid,                         -- Master ของตาปัจจุบัน/ล่าสุด (เปิดเผย)
  master_queue     uuid[] not null default '{}', -- คิว Master ที่เหลือในรอบหมุนนี้
  guesser_uid      uuid,                         -- คนที่ทายถูก
  guess_started_at timestamptz,
  phase_ends_at    timestamptz,
  outcome          text check (outcome in ('NOT_GUESSED','INSIDER_CAUGHT','INSIDER_WINS')),
  revealed_word    text,                         -- null จนถึง RESULT
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- รหัสห้องห้ามซ้ำเฉพาะห้องที่ยังไม่ปิด
create unique index rooms_code_active_idx on public.rooms (code) where phase <> 'CLOSED';

create table public.room_players (
  room_id       uuid not null references public.rooms(id) on delete cascade,
  user_uid      uuid not null,
  nickname      text not null,
  has_voted     boolean not null default false,  -- โชว์ "โหวตแล้ว 5/8" โดยไม่เปิดว่าโหวตใคร
  revealed_role text,                            -- null จนถึง RESULT
  joined_at     timestamptz not null default now(),
  primary key (room_id, user_uid)
);

create table public.player_secrets (
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_uid    uuid not null,
  role        text not null check (role in ('MASTER','INSIDER','COMMON')),
  secret_word text,                              -- มีค่าเฉพาะ MASTER / INSIDER
  primary key (room_id, user_uid)
);

create table public.votes (
  room_id    uuid not null references public.rooms(id) on delete cascade,
  round_no   int  not null,
  voter_uid  uuid not null,
  target_uid uuid not null,
  voted_at   timestamptz not null default now(),
  primary key (room_id, round_no, voter_uid)
);

-- updated_at อัตโนมัติ (ใช้กับ cron ล้างห้องค้าง)
create function private.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger rooms_touch_updated_at
before update on public.rooms
for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- 2. Private helpers (ไม่ถูก expose ผ่าน API)
-- ---------------------------------------------------------------------

create function private.is_room_member(p_room_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.room_players
    where room_id = p_room_id and user_uid = auth.uid()
  );
$$;

create function private.can_see_round_votes(p_room_id uuid, p_round int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.rooms r
    join public.room_players p on p.room_id = r.id and p.user_uid = auth.uid()
    where r.id = p_room_id and r.phase = 'RESULT' and r.round_no = p_round
  );
$$;

create function private.random_code(p_len int) returns text
language sql volatile as $$
  -- ตัด I, O, 0, 1 ออก กันอ่านสับสน (32 ตัว)
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, p_len);
$$;

create function private.clean_nickname(p_nickname text) returns text
language plpgsql immutable as $$
declare
  v text := btrim(coalesce(p_nickname, ''));
begin
  if char_length(v) not between 1 and 20 then
    raise exception 'NICKNAME_INVALID';
  end if;
  return v;
end;
$$;

-- ล็อกแถวห้อง + เช็กว่าผู้เรียกเป็นสมาชิก
create function private.lock_room(p_room_id uuid) returns public.rooms
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or v_room.phase = 'CLOSED' then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if not exists (
    select 1 from public.room_players
    where room_id = p_room_id and user_uid = auth.uid()
  ) then
    raise exception 'NOT_MEMBER';
  end if;
  return v_room;
end;
$$;

-- หยิบ Master คนถัดไปจากคิว ถ้าคิวหมดสับใหม่ (คนที่เพิ่งเป็นไปอยู่ท้ายสุด)
create function private.pick_next_master(p_room_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_room   public.rooms;
  v_queue  uuid[];
  v_master uuid;
begin
  select * into v_room from public.rooms where id = p_room_id;

  -- เก็บเฉพาะคนที่ยังอยู่ในห้อง (คงลำดับเดิม)
  select coalesce(array_agg(q.uid order by q.ord), '{}') into v_queue
  from unnest(v_room.master_queue) with ordinality as q(uid, ord)
  where exists (
    select 1 from public.room_players p
    where p.room_id = p_room_id and p.user_uid = q.uid
  );

  if cardinality(v_queue) = 0 then
    select array_agg(p.user_uid
                     order by coalesce(p.user_uid = v_room.master_uid, false), random())
      into v_queue
    from public.room_players p
    where p.room_id = p_room_id;
  end if;

  v_master := v_queue[1];
  update public.rooms
  set master_queue = v_queue[2:cardinality(v_queue)]
  where id = p_room_id;

  return v_master;
end;
$$;

-- ยกเลิกตาปัจจุบัน กลับ LOBBY โดย "ไม่เปิดเฉลย"
create function private.cancel_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
begin
  select round_no into v_round from public.rooms where id = p_room_id;

  delete from public.player_secrets where room_id = p_room_id;
  delete from public.votes where room_id = p_room_id and round_no = v_round;
  update public.room_players
  set has_voted = false, revealed_role = null
  where room_id = p_room_id;

  update public.rooms set
    phase = 'LOBBY',
    guesser_uid = null,
    guess_started_at = null,
    phase_ends_at = null,
    outcome = null,
    revealed_word = null
  where id = p_room_id;
end;
$$;

-- สรุปผล + เปิดเฉลย (เรียกจาก finish_round / cast_vote เท่านั้น)
create function private.resolve_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room    public.rooms;
  v_outcome text;
  v_targets uuid[];
  v_counts  bigint[];
begin
  select * into v_room from public.rooms where id = p_room_id;

  if v_room.phase = 'GUESSING' then
    v_outcome := 'NOT_GUESSED';                 -- ทายไม่ทัน → ทุกคนแพ้
  else
    select array_agg(t.target_uid order by t.c desc),
           array_agg(t.c          order by t.c desc)
      into v_targets, v_counts
    from (
      select target_uid, count(*) as c
      from public.votes
      where room_id = p_room_id and round_no = v_room.round_no
      group by target_uid
    ) t;

    -- คนที่ได้โหวตสูงสุด (ไม่เสมอ) เป็น Insider → จับได้
    -- เสมอ / ไม่มีใครโหวต → Insider ชนะ (house rule ปรับได้)
    if v_targets is not null
       and (cardinality(v_counts) = 1 or v_counts[1] > v_counts[2])
       and exists (
         select 1 from public.player_secrets
         where room_id = p_room_id and user_uid = v_targets[1] and role = 'INSIDER'
       )
    then
      v_outcome := 'INSIDER_CAUGHT';
    else
      v_outcome := 'INSIDER_WINS';
    end if;
  end if;

  update public.room_players p
  set revealed_role = s.role
  from public.player_secrets s
  where s.room_id = p.room_id and s.user_uid = p.user_uid and p.room_id = p_room_id;

  update public.rooms set
    phase = 'RESULT',
    outcome = v_outcome,
    revealed_word = (
      select secret_word from public.player_secrets
      where room_id = p_room_id and role = 'MASTER'
    ),
    phase_ends_at = null
  where id = p_room_id;
end;
$$;

-- ลบผู้เล่น (ใช้ร่วมกันระหว่าง leave / kick) — ถ้ากลางตา ยกเลิกตานั้น
create function private.remove_player(p_room_id uuid, p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phase text;
begin
  select phase into v_phase from public.rooms where id = p_room_id;
  if v_phase in ('WORD_SELECT','GUESSING','VOTING') then
    perform private.cancel_round(p_room_id);
  end if;

  delete from public.room_players where room_id = p_room_id and user_uid = p_uid;
  update public.rooms
  set master_queue = array_remove(master_queue, p_uid)
  where id = p_room_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Public RPCs — ห้อง
-- ---------------------------------------------------------------------

-- สร้างห้อง → { room_id, code }
create function public.create_room(p_nickname text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_nick    text := private.clean_nickname(p_nickname);
  v_code    text;
  v_room_id uuid;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;

  for i in 1..20 loop
    v_code := private.random_code(4);
    begin
      insert into public.rooms (code, host_uid)
      values (v_code, v_uid)
      returning id into v_room_id;
      exit;
    exception when unique_violation then
      v_room_id := null;
    end;
  end loop;

  if v_room_id is null then raise exception 'CODE_ALLOCATION_FAILED'; end if;

  insert into public.room_players (room_id, user_uid, nickname)
  values (v_room_id, v_uid, v_nick);

  return jsonb_build_object('room_id', v_room_id, 'code', v_code);
end;
$$;

-- เข้าห้องด้วยรหัส → room_id (คนเดิมกลับเข้ามาได้ทุกเฟส เช่นเน็ตหลุด)
create function public.join_room(p_code text, p_nickname text) returns uuid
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

  -- rejoin
  if exists (select 1 from public.room_players where room_id = v_room.id and user_uid = v_uid) then
    update public.room_players set nickname = v_nick
    where room_id = v_room.id and user_uid = v_uid;
    return v_room.id;
  end if;

  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'ROUND_IN_PROGRESS'; end if;
  if (select count(*) from public.room_players where room_id = v_room.id) >= 8 then
    raise exception 'ROOM_FULL';
  end if;

  insert into public.room_players (room_id, user_uid, nickname)
  values (v_room.id, v_uid, v_nick);

  -- คนมาใหม่ต่อท้ายคิว Master ของรอบหมุนปัจจุบัน
  update public.rooms
  set master_queue = case when cardinality(master_queue) > 0
                          then array_append(master_queue, v_uid)
                          else master_queue end
  where id = v_room.id;

  return v_room.id;
end;
$$;

-- ออกจากห้อง (Host ออกไม่ได้ ต้องยุบห้องหรือโอนสิทธิ์)
create function public.leave_room(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid = auth.uid() then raise exception 'HOST_CANNOT_LEAVE'; end if;
  perform private.remove_player(p_room_id, auth.uid());
end;
$$;

create function public.kick_player(p_room_id uuid, p_user_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if p_user_uid = auth.uid() then raise exception 'INVALID_TARGET'; end if;
  if not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_user_uid) then
    raise exception 'INVALID_TARGET';
  end if;
  perform private.remove_player(p_room_id, p_user_uid);
end;
$$;

-- สำรองไว้กรณีเครื่อง Host มีปัญหา
create function public.transfer_host(p_room_id uuid, p_new_host_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if p_new_host_uid = auth.uid()
     or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_new_host_uid)
  then
    raise exception 'INVALID_TARGET';
  end if;
  update public.rooms set host_uid = p_new_host_uid where id = p_room_id;
end;
$$;

-- ยุบห้อง: ล้างความลับทันที แล้วตั้ง CLOSED ให้ทุกเครื่องเห็นผ่าน Realtime
-- (แถวจริงถูกลบโดย cron ด้านล่าง)
create function public.disband_room(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;

  delete from public.player_secrets where room_id = p_room_id;
  delete from public.votes where room_id = p_room_id;
  update public.rooms set
    phase = 'CLOSED',
    revealed_word = null,
    phase_ends_at = null
  where id = p_room_id;
end;
$$;

create function public.update_settings(p_room_id uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
  v_new  jsonb;
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'BAD_PHASE'; end if;

  v_new := v_room.settings || coalesce(p_settings, '{}'::jsonb);

  if jsonb_typeof(v_new->'guessingTimeSec') <> 'number'
     or (v_new->>'guessingTimeSec')::numeric not between 60 and 900
     or jsonb_typeof(v_new->'insiderCount') <> 'number'
     or (v_new->>'insiderCount')::numeric not in (1, 2)
     or jsonb_typeof(v_new->'hideInsiderCount') <> 'boolean'
     or jsonb_typeof(v_new->'manualStartTimer') <> 'boolean'
     or jsonb_typeof(v_new->'selectedCategories') <> 'array'
     or jsonb_array_length(v_new->'selectedCategories') = 0
     or coalesce(v_new->>'language', '') not in ('th','en')
  then
    raise exception 'SETTINGS_INVALID';
  end if;

  update public.rooms set settings = jsonb_build_object(
    'guessingTimeSec',    (v_new->>'guessingTimeSec')::int,
    'insiderCount',       (v_new->>'insiderCount')::int,
    'hideInsiderCount',   v_new->'hideInsiderCount',
    'manualStartTimer',   v_new->'manualStartTimer',
    'selectedCategories', v_new->'selectedCategories',
    'language',           v_new->'language'
  )
  where id = p_room_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Public RPCs — ตาเกม
-- ---------------------------------------------------------------------

-- Host: เริ่มตาใหม่ → ระบบเลือก Master → WORD_SELECT  (Host ไม่เคยแตะคำ)
create function public.start_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room   public.rooms := private.lock_room(p_room_id);
  v_master uuid;
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'BAD_PHASE'; end if;
  if (select count(*) from public.room_players where room_id = p_room_id) < 4 then
    raise exception 'NOT_ENOUGH_PLAYERS';
  end if;

  v_master := private.pick_next_master(p_room_id);

  delete from public.player_secrets where room_id = p_room_id;
  delete from public.votes where room_id = p_room_id;
  update public.room_players
  set has_voted = false, revealed_role = null
  where room_id = p_room_id;

  update public.rooms set
    phase = 'WORD_SELECT',
    round_no = round_no + 1,
    master_uid = v_master,
    guesser_uid = null,
    guess_started_at = null,
    phase_ends_at = null,
    outcome = null,
    revealed_word = null
  where id = p_room_id;
end;
$$;

-- Host: Master ไม่ว่าง/หลุด → ข้ามไปคนถัดไป
create function public.skip_master(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase <> 'WORD_SELECT' then raise exception 'BAD_PHASE'; end if;

  update public.rooms
  set master_uid = private.pick_next_master(p_room_id)
  where id = p_room_id;
end;
$$;

-- Master: ส่งคำ → สุ่ม Insider + แจกคำ → GUESSING
create function public.submit_secret_word(p_room_id uuid, p_secret_word text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room          public.rooms := private.lock_room(p_room_id);
  v_word          text := btrim(coalesce(p_secret_word, ''));
  v_others        uuid[];
  v_total         int;
  v_insider_count int;
  v_manual        boolean;
  v_sec           int;
begin
  if v_room.phase <> 'WORD_SELECT' then raise exception 'BAD_PHASE'; end if;
  if v_room.master_uid is distinct from auth.uid() then raise exception 'NOT_MASTER'; end if;
  if char_length(v_word) not between 1 and 50 then raise exception 'WORD_INVALID'; end if;

  select coalesce(array_agg(user_uid order by random()), '{}') into v_others
  from public.room_players
  where room_id = p_room_id and user_uid <> v_room.master_uid;

  v_total := cardinality(v_others) + 1;
  if v_total < 4 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;

  -- Insider 2 คนได้เฉพาะเมื่อมีผู้เล่น 7 คนขึ้นไป
  v_insider_count := coalesce((v_room.settings->>'insiderCount')::int, 1);
  if v_total < 7 then
    v_insider_count := 1;
  elsif coalesce((v_room.settings->>'hideInsiderCount')::boolean, false) then
    v_insider_count := 1 + floor(random() * 2)::int;
  end if;

  delete from public.player_secrets where room_id = p_room_id;

  insert into public.player_secrets (room_id, user_uid, role, secret_word)
  values (p_room_id, v_room.master_uid, 'MASTER', v_word);

  insert into public.player_secrets (room_id, user_uid, role, secret_word)
  select p_room_id,
         o.uid,
         case when o.ord <= v_insider_count then 'INSIDER' else 'COMMON' end,
         case when o.ord <= v_insider_count then v_word end
  from unnest(v_others) with ordinality as o(uid, ord);

  v_sec    := coalesce((v_room.settings->>'guessingTimeSec')::int, 300);
  v_manual := coalesce((v_room.settings->>'manualStartTimer')::boolean, false);

  update public.rooms set
    phase = 'GUESSING',
    guess_started_at = case when v_manual then null else now() end,
    phase_ends_at    = case when v_manual then null else now() + make_interval(secs => v_sec) end
  where id = p_room_id;
end;
$$;

-- Master: เริ่มจับเวลาเอง (เมื่อเปิด manualStartTimer)
create function public.start_guess_timer(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'GUESSING' or v_room.guess_started_at is not null then
    raise exception 'BAD_PHASE';
  end if;
  if v_room.master_uid is distinct from auth.uid() then raise exception 'NOT_MASTER'; end if;

  update public.rooms set
    guess_started_at = now(),
    phase_ends_at = now() + make_interval(
      secs => coalesce((v_room.settings->>'guessingTimeSec')::int, 300))
  where id = p_room_id;
end;
$$;

-- Master: มีคนทายถูก → VOTING  (เวลาโหวต = เวลาที่ใช้ทายไป แบบพลิกนาฬิกาทราย)
create function public.mark_word_guessed(p_room_id uuid, p_guesser_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
  v_vote interval;
begin
  if v_room.phase <> 'GUESSING' or v_room.guess_started_at is null then
    raise exception 'BAD_PHASE';
  end if;
  if v_room.master_uid is distinct from auth.uid() then raise exception 'NOT_MASTER'; end if;
  if now() > v_room.phase_ends_at + interval '2 seconds' then raise exception 'TIME_UP'; end if;
  if p_guesser_uid = v_room.master_uid
     or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_guesser_uid)
  then
    raise exception 'INVALID_TARGET';
  end if;

  v_vote := greatest(least(now(), v_room.phase_ends_at) - v_room.guess_started_at,
                     interval '30 seconds');

  update public.rooms set
    phase = 'VOTING',
    guesser_uid = p_guesser_uid,
    phase_ends_at = now() + v_vote
  where id = p_room_id;
end;
$$;

-- ทุกคน (รวม Master): โหวตหา Insider — เปลี่ยนใจได้จนกว่าจะหมดเวลา
-- โหวตครบทุกคน → สรุปผลอัตโนมัติ
create function public.cast_vote(p_room_id uuid, p_target_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'VOTING' then raise exception 'BAD_PHASE'; end if;
  if now() > v_room.phase_ends_at + interval '2 seconds' then raise exception 'TIME_UP'; end if;
  if p_target_uid = auth.uid()
     or p_target_uid = v_room.master_uid
     or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_target_uid)
  then
    raise exception 'INVALID_TARGET';
  end if;

  insert into public.votes (room_id, round_no, voter_uid, target_uid)
  values (p_room_id, v_room.round_no, auth.uid(), p_target_uid)
  on conflict (room_id, round_no, voter_uid)
  do update set target_uid = excluded.target_uid, voted_at = now();

  update public.room_players set has_voted = true
  where room_id = p_room_id and user_uid = auth.uid();

  if (select count(*) from public.votes where room_id = p_room_id and round_no = v_room.round_no)
     >= (select count(*) from public.room_players where room_id = p_room_id)
  then
    perform private.resolve_round(p_room_id);
  end if;
end;
$$;

-- ใครก็เรียกได้เมื่อนาฬิกาหมด (idempotent) — เปิดเฉลยได้ "เฉพาะเมื่อถึงเวลาจริง"
create function public.finish_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase = 'RESULT' then
    return;
  end if;

  if v_room.phase in ('GUESSING','VOTING')
     and v_room.phase_ends_at is not null
     and now() >= v_room.phase_ends_at
  then
    perform private.resolve_round(p_room_id);
  else
    raise exception 'TOO_EARLY';
  end if;
end;
$$;

-- Host: ยกเลิกตานี้ (ไม่เปิดเฉลย)
create function public.cancel_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('WORD_SELECT','GUESSING','VOTING') then raise exception 'BAD_PHASE'; end if;
  perform private.cancel_round(p_room_id);
end;
$$;

-- ให้ client คำนวณ clock offset
create function public.get_server_time() returns timestamptz
language sql stable as $$
  select now();
$$;

-- ---------------------------------------------------------------------
-- 5. RLS + Grants — client อ่านอย่างเดียว
-- ---------------------------------------------------------------------

alter table public.rooms          enable row level security;
alter table public.room_players   enable row level security;
alter table public.player_secrets enable row level security;
alter table public.votes          enable row level security;

revoke all on public.rooms, public.room_players, public.player_secrets, public.votes
  from anon, authenticated;
grant select on public.rooms, public.room_players, public.player_secrets, public.votes
  to authenticated;

create policy "members read room" on public.rooms
  for select to authenticated using (private.is_room_member(id));

create policy "members read players" on public.room_players
  for select to authenticated using (private.is_room_member(room_id));

create policy "read own secret only" on public.player_secrets
  for select to authenticated using (user_uid = auth.uid());

create policy "read own vote, or all votes at RESULT" on public.votes
  for select to authenticated
  using (voter_uid = auth.uid() or private.can_see_round_votes(room_id, round_no));

-- private: ปิดทั้งหมด เปิดเฉพาะ 2 ตัวที่ policy ใช้
revoke all on schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_room_member(uuid)           to authenticated;
grant execute on function private.can_see_round_votes(uuid, int) to authenticated;

-- public RPC: เฉพาะผู้ที่ล็อกอินแล้ว (Anonymous Auth ได้ role authenticated)
revoke execute on function
  public.create_room(text),
  public.join_room(text, text),
  public.leave_room(uuid),
  public.kick_player(uuid, uuid),
  public.transfer_host(uuid, uuid),
  public.disband_room(uuid),
  public.update_settings(uuid, jsonb),
  public.start_round(uuid),
  public.skip_master(uuid),
  public.submit_secret_word(uuid, text),
  public.start_guess_timer(uuid),
  public.mark_word_guessed(uuid, uuid),
  public.cast_vote(uuid, uuid),
  public.finish_round(uuid),
  public.cancel_round(uuid),
  public.get_server_time()
from public, anon;

grant execute on function
  public.create_room(text),
  public.join_room(text, text),
  public.leave_room(uuid),
  public.kick_player(uuid, uuid),
  public.transfer_host(uuid, uuid),
  public.disband_room(uuid),
  public.update_settings(uuid, jsonb),
  public.start_round(uuid),
  public.skip_master(uuid),
  public.submit_secret_word(uuid, text),
  public.start_guess_timer(uuid),
  public.mark_word_guessed(uuid, uuid),
  public.cast_vote(uuid, uuid),
  public.finish_round(uuid),
  public.cancel_round(uuid),
  public.get_server_time()
to authenticated;

-- ---------------------------------------------------------------------
-- 6. Realtime
-- ---------------------------------------------------------------------

alter publication supabase_realtime add table public.rooms, public.room_players;

-- ---------------------------------------------------------------------
-- 7. ล้างห้องอัตโนมัติ — เปิด pg_cron ก่อน (Dashboard → Database → Extensions)
--    แล้วค่อยรันส่วนนี้แยก
-- ---------------------------------------------------------------------
-- select cron.schedule(
--   'insider-purge-rooms',
--   '*/15 * * * *',
--   $$
--     delete from public.rooms
--     where (phase = 'CLOSED' and updated_at < now() - interval '15 minutes')
--        or updated_at < now() - interval '6 hours';
--   $$
-- );
