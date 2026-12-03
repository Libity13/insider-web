-- =====================================================================
-- House rule: Master ห้ามโหวต (ตกลงกับวง 3 ธ.ค. 2026)
--
--   * cast_vote จาก Master → MASTER_CANNOT_VOTE
--   * "โหวตครบ" = ทุกคนยกเว้น Master โหวต/งดครบ → สรุปผลอัตโนมัติ
--   * นอกนั้นเหมือนเดิม (งดออกเสียงได้, ห้ามโหวตตัวเองและ Master, เปลี่ยนใจได้จนหมดเวลา)
--
-- ต้องตรงกับ VoteStep ใน src/screens/local/LocalGame.tsx (ไม่ส่งมือถือให้ Master โหวต)
-- รันใน Supabase SQL Editor หลัง 20261203010000_question_turns.sql
-- =====================================================================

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
