-- =====================================================================
-- แก้ความเข้าใจผิดใน 20261211010000: ที่วงให้จำกัดคือ "ปุ่มรู้ตัว Insider แล้ว" ไม่ใช่การโหวต
--   1. ชี้ตัว Insider ได้ครั้งเดียวต่อตา "ทั้งวง" (เดิมคนละครั้ง)
--      มีคนชี้ไปแล้ว → ALREADY_ACCUSED และปุ่มหายจากทุกเครื่อง
--      Insider กดแล้วถูกปฏิเสธ (NOT_COMMON) ไม่นับเป็นการใช้สิทธิ์ของวง
--   2. โหวตกลับเป็นเหมือนเดิม: เปลี่ยนใจได้จนหมดเวลา/โหวตครบ
--   ทดเวลา (extend_time) ไม่เปลี่ยน
--
-- รันใน Supabase SQL Editor หลัง 20261211010000_one_vote_extend_time.sql
-- =====================================================================

-- เหมือน 20261202020000_accuse_insider.sql ยกเว้นเช็กการชี้ของทั้งห้อง ไม่ใช่เฉพาะผู้เรียก
-- (lock_room ล็อกแถวห้องไว้ → กดพร้อมกันสองคน ได้ชี้คนเดียว)
create or replace function public.accuse_insider(p_room_id uuid, p_target_uid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_room    public.rooms := private.lock_room(p_room_id);
  v_correct boolean;
begin
  if v_room.phase <> 'GUESSING' or v_room.guess_started_at is null then raise exception 'BAD_PHASE'; end if;
  if now() > v_room.phase_ends_at then raise exception 'TIME_UP'; end if;

  if exists (
    select 1 from public.room_players
    where room_id = p_room_id and accused_uid is not null
  ) then
    raise exception 'ALREADY_ACCUSED';
  end if;

  if not exists (
    select 1 from public.player_secrets
    where room_id = p_room_id and user_uid = auth.uid() and role = 'COMMON'
  ) then
    raise exception 'NOT_COMMON';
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

-- คืนค่าตาม 20261203020000_master_no_vote.sql (โหวตซ้ำ = เปลี่ยนใจ)
create or replace function public.cast_vote(p_room_id uuid, p_target_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'VOTING' then raise exception 'BAD_PHASE'; end if;
  if auth.uid() = v_room.master_uid then raise exception 'MASTER_CANNOT_VOTE'; end if;
  if now() > v_room.phase_ends_at + interval '2 seconds' then raise exception 'TIME_UP'; end if;
  if p_target_uid is not null and (
       p_target_uid = auth.uid()
       or p_target_uid = v_room.master_uid
       or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_target_uid)
     )
  then
    raise exception 'INVALID_TARGET';
  end if;

  insert into public.votes (room_id, round_no, voter_uid, target_uid)
  values (p_room_id, v_room.round_no, auth.uid(), p_target_uid)
  on conflict (room_id, round_no, voter_uid)
  do update set target_uid = excluded.target_uid, voted_at = now();

  update public.room_players set has_voted = true
  where room_id = p_room_id and user_uid = auth.uid();

  -- โหวตครบ = ทุกคนยกเว้น Master
  if (select count(*) from public.votes where room_id = p_room_id and round_no = v_room.round_no)
     >= (select count(*) from public.room_players where room_id = p_room_id and user_uid <> v_room.master_uid)
  then
    perform private.resolve_round(p_room_id);
  end if;
end;
$$;
