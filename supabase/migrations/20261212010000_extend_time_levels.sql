-- =====================================================================
-- House rule (12 ธ.ค. 2026): ทดเวลาแบบไล่เลเวล — Master กดได้คนเดียว
--   ใครอยากทดเวลาให้บอก Master แล้วกิน จากนั้น Master กดให้
--     ครั้งที่ 1  ครึ่งเป๊ก  +30 วิ
--     ครั้งที่ 2  1 เป๊ก     +60 วิ (30 × 2)
--     ครั้งที่ 3  2 เป๊ก     +90 วิ (30 × 3)
--   ครบ 3 ครั้งต่อตาแล้ว → EXTEND_LIMIT (เริ่มนับใหม่ทุกตา — trigger rooms_shuffle_ask_order ล้างให้)
--
-- ต้องตรงกับ EXTEND_SEC / EXTEND_MAX ใน src/types/game.ts
-- รันใน Supabase SQL Editor หลัง 20261212000000_one_accusation_per_round.sql
-- =====================================================================

create or replace function public.extend_time(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase <> 'GUESSING' or v_room.phase_ends_at is null then raise exception 'BAD_PHASE'; end if;
  if v_room.master_uid is distinct from auth.uid() then raise exception 'NOT_MASTER'; end if;
  if v_room.extend_count >= 3 then raise exception 'EXTEND_LIMIT'; end if;
  if now() >= v_room.phase_ends_at then raise exception 'TIME_UP'; end if;

  update public.rooms set
    phase_ends_at = v_room.phase_ends_at + make_interval(secs => 30 * (v_room.extend_count + 1)),
    extend_count  = v_room.extend_count + 1,
    extended_by   = auth.uid()
  where id = p_room_id;
end;
$$;
