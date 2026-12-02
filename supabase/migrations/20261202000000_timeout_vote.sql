-- =====================================================================
-- House rule (เล่นจริง 1 ธ.ค. 2026): หมดเวลาทายคำ → ยังได้โหวตหา Insider
--
-- เดิม:  หมดเวลาทายคำ → RESULT ทันที (NOT_GUESSED ทุกคนแพ้)
-- ใหม่:  หมดเวลาทายคำ → VOTING (ไม่มีคนทายถูก, guesser_uid = null)
--        เวลาโหวต = settings.timeoutVotingSec (Host เลือก 60–180 วิ, ค่าเริ่มต้น 120)
--        ผลตัดสินเหมือนกรณีทายถูก: โหวตถูก = INSIDER_CAUGHT, ผิด/เสมอ/ไม่มีโหวต = INSIDER_WINS
--        กรณีทายถูก (mark_word_guessed) ยังใช้เวลาโหวตแบบพลิกนาฬิกาทรายเหมือนเดิม
--
-- ต้องตรงกับ src/hooks/useLocalGame.ts (FINISH) และ src/game/rules.ts
-- รันใน Supabase SQL Editor หลัง 20261130000000_insider.sql
-- =====================================================================

-- ค่าเริ่มต้นของห้องใหม่
alter table public.rooms alter column settings set default '{
  "guessingTimeSec": 300,
  "timeoutVotingSec": 120,
  "insiderCount": 1,
  "hideInsiderCount": false,
  "manualStartTimer": false,
  "selectedCategories": ["objects","food","places","animals"],
  "language": "th"
}'::jsonb;

-- ห้องที่มีอยู่แล้ว: เติมค่าที่ขาด
update public.rooms
set settings = settings || '{"timeoutVotingSec": 120}'::jsonb
where not settings ? 'timeoutVotingSec';

-- ตั้งค่า: รับ timeoutVotingSec เพิ่ม
create or replace function public.update_settings(p_room_id uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
  v_new  jsonb;
begin
  if v_room.host_uid is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'BAD_PHASE'; end if;

  v_new := '{"timeoutVotingSec": 120}'::jsonb || v_room.settings || coalesce(p_settings, '{}'::jsonb);

  -- เช็กชนิดก่อนแปลงเป็นตัวเลข (กัน cast error แทนที่จะได้ SETTINGS_INVALID)
  if jsonb_typeof(v_new->'guessingTimeSec') is distinct from 'number'
     or jsonb_typeof(v_new->'timeoutVotingSec') is distinct from 'number'
     or jsonb_typeof(v_new->'insiderCount') is distinct from 'number'
     or jsonb_typeof(v_new->'hideInsiderCount') is distinct from 'boolean'
     or jsonb_typeof(v_new->'manualStartTimer') is distinct from 'boolean'
     or jsonb_typeof(v_new->'selectedCategories') is distinct from 'array'
     or coalesce(v_new->>'language', '') not in ('th','en')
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
    'selectedCategories', v_new->'selectedCategories',
    'language',           v_new->'language'
  )
  where id = p_room_id;
end;
$$;

-- หมดเวลา: GUESSING → VOTING (ใหม่), VOTING → RESULT (เหมือนเดิม)
-- ใครก็เรียกได้ เรียกซ้ำได้ — ทำงานเฉพาะเมื่อถึงเวลาจริง (กันแอบดูเฉลย)
create or replace function public.finish_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase = 'RESULT' then
    return;
  end if;

  if v_room.phase not in ('GUESSING','VOTING')
     or v_room.phase_ends_at is null
     or now() < v_room.phase_ends_at
  then
    raise exception 'TOO_EARLY';
  end if;

  if v_room.phase = 'GUESSING' then
    update public.rooms set
      phase = 'VOTING',
      guesser_uid = null,
      phase_ends_at = now() + make_interval(
        secs => coalesce((v_room.settings->>'timeoutVotingSec')::int, 120))
    where id = p_room_id;
  else
    perform private.resolve_round(p_room_id);
  end if;
end;
$$;
