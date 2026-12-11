-- =====================================================================
-- House rules (ตกลงกับวง 11 ธ.ค. 2026)
--   1. โหวตได้ครั้งเดียวต่อตา — ยืนยันแล้วเปลี่ยนไม่ได้ (รวมการงดออกเสียง) → ALREADY_VOTED
--   2. ทดเวลา: กินครึ่งเป๊ก ต่อเวลาทายคำ 30 วินาที — ทุกคนในห้องกดได้ ไม่จำกัดจำนวนครั้ง
--      กดได้เฉพาะระหว่างทายคำที่นาฬิกายังเดินอยู่ (หมดเวลาแล้ว → TIME_UP)
--
-- รันใน Supabase SQL Editor หลัง 20261211000000_timeout_reveal.sql
-- =====================================================================

-- ---------- 1. โหวตครั้งเดียว ----------
-- เหมือน 20261203020000_master_no_vote.sql ยกเว้นโหวตซ้ำไม่ได้
create or replace function public.cast_vote(p_room_id uuid, p_target_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'VOTING' then raise exception 'BAD_PHASE'; end if;
  if auth.uid() = v_room.master_uid then raise exception 'MASTER_CANNOT_VOTE'; end if;
  if now() > v_room.phase_ends_at + interval '2 seconds' then raise exception 'TIME_UP'; end if;
  if exists (
    select 1 from public.votes
    where room_id = p_room_id and round_no = v_room.round_no and voter_uid = auth.uid()
  ) then
    raise exception 'ALREADY_VOTED';
  end if;
  if p_target_uid is not null and (
       p_target_uid = auth.uid()
       or p_target_uid = v_room.master_uid
       or not exists (select 1 from public.room_players where room_id = p_room_id and user_uid = p_target_uid)
     )
  then
    raise exception 'INVALID_TARGET';
  end if;

  insert into public.votes (room_id, round_no, voter_uid, target_uid)
  values (p_room_id, v_room.round_no, auth.uid(), p_target_uid);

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

-- ---------- 2. ทดเวลา ----------
alter table public.rooms
  add column if not exists extend_count int not null default 0,  -- ทดเวลาไปแล้วกี่ครั้งในตานี้
  add column if not exists extended_by  uuid;                    -- คนที่กดล่าสุด (ทุกเครื่องใช้แสดงว่าใครกิน)

-- เข้าช่วงทายคำ: สุ่มลำดับถามใหม่ (เหมือนเดิม) + ล้างตัวนับทดเวลาของตาก่อน
create or replace function private.shuffle_ask_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.phase = 'GUESSING' and old.phase is distinct from 'GUESSING' then
    select coalesce(array_agg(user_uid order by random()), '{}')
      into new.ask_order
    from public.room_players
    where room_id = new.id and user_uid is distinct from new.master_uid;
    new.ask_index := 0;
    new.extend_count := 0;
    new.extended_by := null;
  end if;
  return new;
end;
$$;

create or replace function public.extend_time(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'GUESSING' or v_room.phase_ends_at is null then raise exception 'BAD_PHASE'; end if;
  if now() >= v_room.phase_ends_at then raise exception 'TIME_UP'; end if;

  update public.rooms set
    phase_ends_at = v_room.phase_ends_at + interval '30 seconds',
    extend_count  = v_room.extend_count + 1,
    extended_by   = auth.uid()
  where id = p_room_id;
end;
$$;

revoke execute on function private.shuffle_ask_order() from public, anon, authenticated;
revoke execute on function public.extend_time(uuid)    from public, anon;
grant  execute on function public.extend_time(uuid)    to authenticated;
