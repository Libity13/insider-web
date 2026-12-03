-- =====================================================================
-- รองรับผู้เล่นสูงสุด 10 คน (เดิม 8) — feedback จากเล่นจริง 1 ธ.ค. 2026
-- ต้องตรงกับ MAX_PLAYERS ใน src/types/game.ts
-- Insider 2 คนยังเปิดได้ตั้งแต่ 7 คน (TWO_INSIDERS_MIN_PLAYERS) — ไม่เปลี่ยน
-- รันใน Supabase SQL Editor หลัง 20261202020000_accuse_insider.sql
-- =====================================================================

-- เหมือนเดิมทุกอย่าง ยกเว้นห้องเต็มที่ 10 คน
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

  -- rejoin
  if exists (select 1 from public.room_players where room_id = v_room.id and user_uid = v_uid) then
    update public.room_players set nickname = v_nick
    where room_id = v_room.id and user_uid = v_uid;
    return v_room.id;
  end if;

  if v_room.phase not in ('LOBBY','RESULT') then raise exception 'ROUND_IN_PROGRESS'; end if;
  if (select count(*) from public.room_players where room_id = v_room.id) >= 10 then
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
