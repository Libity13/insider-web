-- =====================================================================
-- House rule: ปุ่ม "รู้ตัว Insider แล้ว" — ชี้ตัวระหว่างทายคำ (โหมดแยกเครื่อง)
--
-- กติกา (ตกลงกับวง 2–3 ธ.ค. 2026):
--   * ชี้ได้เฉพาะ "ชาวบ้าน" (COMMON) — Insider/Master กดแล้วถูกปฏิเสธ (NOT_COMMON)
--     ปุ่มแสดงให้ทุกคนที่ไม่ใช่ Master เห็นเหมือนกัน → หน้าจอไม่ฟ้องว่าใครเป็น Insider
--   * ชี้ได้คนละ 1 ครั้งต่อตา, เฉพาะช่วง GUESSING ที่เริ่มจับเวลาแล้ว
--   * ชี้ผิด: ไม่มีโทษ — ทุกคนเห็นว่า "X ชี้ Y แต่ไม่ใช่" แล้วเล่นต่อ
--   * ชี้ถูก: จบตาทันที → RESULT: INSIDER_CAUGHT (ไม่ต้องทายคำต่อ ไม่ต้องโหวต)
--     บทลงโทษของวง (Insider + Master หมดแก้ว) แสดงที่หน้าเฉลยฝั่งแอป
--   * ยังไม่มีใครชี้ถูก → พฤติกรรมเดิมทุกอย่าง (ทายถูก/หมดเวลา → โหวต)
--
-- revealed_role / revealed_word ยังถูกเขียนที่ private.reveal_round เท่านั้น (ตอนจบตา)
-- รันใน Supabase SQL Editor หลัง 20261202010000_abstain_vote.sql
-- =====================================================================

alter table public.room_players
  add column if not exists accused_uid     uuid,     -- คนที่ผู้เล่นนี้ชี้ในตานี้ (null = ยังไม่ชี้)
  add column if not exists accused_correct boolean;  -- ผลการชี้ (เปิดเผยทันที)

-- ---------------------------------------------------------------------
-- เปิดเฉลย + จบตาด้วยผลที่กำหนด (ใช้ร่วมกันระหว่างโหวต และชี้ตัวถูก)
-- ---------------------------------------------------------------------
create or replace function private.reveal_round(p_room_id uuid, p_outcome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.room_players p
  set revealed_role = s.role
  from public.player_secrets s
  where s.room_id = p.room_id and s.user_uid = p.user_uid and p.room_id = p_room_id;

  update public.rooms set
    phase = 'RESULT',
    outcome = p_outcome,
    revealed_word = (
      select secret_word from public.player_secrets
      where room_id = p_room_id and role = 'MASTER'
    ),
    phase_ends_at = null
  where id = p_room_id;
end;
$$;

-- ผลโหวต (เหมือนเดิม: นับเฉพาะโหวตที่มีเป้าหมาย) → reveal_round
create or replace function private.resolve_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room    public.rooms;
  v_targets uuid[];
  v_counts  bigint[];
begin
  select * into v_room from public.rooms where id = p_room_id;

  select array_agg(t.target_uid order by t.c desc),
         array_agg(t.c          order by t.c desc)
    into v_targets, v_counts
  from (
    select target_uid, count(*) as c
    from public.votes
    where room_id = p_room_id and round_no = v_room.round_no and target_uid is not null
    group by target_uid
  ) t;

  if v_targets is not null
     and (cardinality(v_counts) = 1 or v_counts[1] > v_counts[2])
     and exists (
       select 1 from public.player_secrets
       where room_id = p_room_id and user_uid = v_targets[1] and role = 'INSIDER'
     )
  then
    perform private.reveal_round(p_room_id, 'INSIDER_CAUGHT');
  else
    perform private.reveal_round(p_room_id, 'INSIDER_WINS');
  end if;
end;
$$;

-- ยกเลิกตา: ล้างการชี้ตัวด้วย
create or replace function private.cancel_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
begin
  select round_no into v_round from public.rooms where id = p_room_id;

  delete from public.player_secrets where room_id = p_room_id;
  delete from public.votes where room_id = p_room_id and round_no = v_round;
  update public.room_players
  set has_voted = false, revealed_role = null, accused_uid = null, accused_correct = null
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

-- เริ่มตา: ล้างการชี้ตัวด้วย (นอกนั้นเหมือนเดิม)
create or replace function public.start_round(p_room_id uuid) returns void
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
  set has_voted = false, revealed_role = null, accused_uid = null, accused_correct = null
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

-- ชาวบ้านชี้ตัว Insider → คืน true ถ้าชี้ถูก (ตานั้นจบทันที)
create or replace function public.accuse_insider(p_room_id uuid, p_target_uid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_room    public.rooms := private.lock_room(p_room_id);
  v_correct boolean;
begin
  if v_room.phase <> 'GUESSING' or v_room.guess_started_at is null then raise exception 'BAD_PHASE'; end if;
  if now() > v_room.phase_ends_at then raise exception 'TIME_UP'; end if;

  if not exists (
    select 1 from public.player_secrets
    where room_id = p_room_id and user_uid = auth.uid() and role = 'COMMON'
  ) then
    raise exception 'NOT_COMMON';
  end if;

  if exists (
    select 1 from public.room_players
    where room_id = p_room_id and user_uid = auth.uid() and accused_uid is not null
  ) then
    raise exception 'ALREADY_ACCUSED';
  end if;

  if p_target_uid is null
     or p_target_uid = auth.uid()
     or p_target_uid = v_room.master_uid
     or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_target_uid)
  then
    raise exception 'INVALID_TARGET';
  end if;

  v_correct := exists (
    select 1 from public.player_secrets
    where room_id = p_room_id and user_uid = p_target_uid and role = 'INSIDER'
  );

  update public.room_players
  set accused_uid = p_target_uid, accused_correct = v_correct
  where room_id = p_room_id and user_uid = auth.uid();

  if v_correct then
    perform private.reveal_round(p_room_id, 'INSIDER_CAUGHT');
  end if;

  return v_correct;
end;
$$;

-- สิทธิ์: helper ภายในปิดทั้งหมด, RPC ใหม่เฉพาะผู้ที่ล็อกอินแล้ว
revoke execute on function private.reveal_round(uuid, text)   from public, anon, authenticated;
revoke execute on function private.resolve_round(uuid)        from public, anon, authenticated;
revoke execute on function private.cancel_round(uuid)         from public, anon, authenticated;
revoke execute on function public.accuse_insider(uuid, uuid)  from public, anon;
grant  execute on function public.accuse_insider(uuid, uuid)  to authenticated;
