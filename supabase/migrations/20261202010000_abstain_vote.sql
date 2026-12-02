-- =====================================================================
-- House rule: ปุ่ม "ไม่ประสงค์ลงคะแนน" ตอนโหวต
--
-- votes.target_uid = null  → งดออกเสียง
--   * นับว่าโหวตแล้ว (has_voted, โหวตครบ → สรุปผลอัตโนมัติ)
--   * ไม่นับคะแนนให้ใคร — resolve_round เทียบเฉพาะคะแนนที่มีเป้าหมาย
--   * งดทุกคน = ไม่มีโหวต → INSIDER_WINS (เหมือนเดิม)
--   * เปลี่ยนใจได้จนหมดเวลา (upsert เหมือนโหวตปกติ)
--
-- ต้องตรงกับ tallyVotes ใน src/game/rules.ts
-- รันใน Supabase SQL Editor หลัง 20261202000000_timeout_vote.sql
-- =====================================================================

alter table public.votes alter column target_uid drop not null;

-- p_target_uid = null → งดออกเสียง
create or replace function public.cast_vote(p_room_id uuid, p_target_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'VOTING' then raise exception 'BAD_PHASE'; end if;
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

  if (select count(*) from public.votes where room_id = p_room_id and round_no = v_room.round_no)
     >= (select count(*) from public.room_players where room_id = p_room_id)
  then
    perform private.resolve_round(p_room_id);
  end if;
end;
$$;

-- เหมือนเดิมทุกอย่าง ยกเว้นนับเฉพาะโหวตที่มีเป้าหมาย (ข้ามคนงดออกเสียง)
create or replace function private.resolve_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room    public.rooms;
  v_outcome text;
  v_targets uuid[];
  v_counts  bigint[];
begin
  select * into v_room from public.rooms where id = p_room_id;

  if v_room.phase = 'GUESSING' then
    v_outcome := 'NOT_GUESSED';                 -- ไม่ถูกใช้แล้ว (finish_round พาไป VOTING) — เก็บไว้กันพลาด
  else
    select array_agg(t.target_uid order by t.c desc),
           array_agg(t.c          order by t.c desc)
      into v_targets, v_counts
    from (
      select target_uid, count(*) as c
      from public.votes
      where room_id = p_room_id and round_no = v_room.round_no and target_uid is not null
      group by target_uid
    ) t;

    -- คนที่ได้โหวตสูงสุด (ไม่เสมอ) เป็น Insider → จับได้
    -- เสมอ / ไม่มีใครโหวต (หรืองดทั้งหมด) → Insider ชนะ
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

-- create or replace คงสิทธิ์เดิมไว้ แต่ย้ำอีกครั้งให้ชัด
revoke execute on function private.resolve_round(uuid) from public, anon, authenticated;
