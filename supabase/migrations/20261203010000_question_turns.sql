-- =====================================================================
-- บอกตาคนถามคำถาม Master (โหมดแยกเครื่อง) — ตกลงกับวง 3 ธ.ค. 2026
--
--   * เข้าช่วง GUESSING → สุ่มลำดับคนถามใหม่ทุกตา (ทุกคนยกเว้น Master) — trigger บน rooms
--     ลำดับเปิดเผยได้: สุ่มจากทุกคนที่ไม่ใช่ Master จึงไม่บอกใบ้เรื่อง Insider
--   * คนที่ถึงตากด "ถามแล้ว" → ส่งตาให้คนถัดไป (วนรอบ)
--   * Master กด "ข้ามคนนี้" ได้ กันตาค้างเมื่อคนนั้นไม่ได้ดูจอ
--   * มีคนออก/โดนเตะกลางตา = ตาถูกยกเลิกอยู่แล้ว ลำดับจึงไม่มีคนที่ไม่อยู่ในห้อง
--
-- รันใน Supabase SQL Editor หลัง 20261203000000_ten_players.sql
-- =====================================================================

alter table public.rooms
  add column if not exists ask_order uuid[] not null default '{}',  -- ลำดับคนถามของตานี้
  add column if not exists ask_index int    not null default 0;     -- ตำแหน่งคนที่ถึงตา (0-based)

-- เข้าช่วงทายคำ → สุ่มลำดับใหม่
create or replace function private.shuffle_ask_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.phase = 'GUESSING' and old.phase is distinct from 'GUESSING' then
    select coalesce(array_agg(user_uid order by random()), '{}')
      into new.ask_order
    from public.room_players
    where room_id = new.id and user_uid is distinct from new.master_uid;
    new.ask_index := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists rooms_shuffle_ask_order on public.rooms;
create trigger rooms_shuffle_ask_order
before update on public.rooms
for each row execute function private.shuffle_ask_order();

-- คนที่ถึงตากด "ถามแล้ว" หรือ Master กด "ข้ามคนนี้" → คนถัดไป
create or replace function public.pass_question(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room  public.rooms := private.lock_room(p_room_id);
  v_count int := cardinality(v_room.ask_order);
begin
  if v_room.phase <> 'GUESSING' or v_count = 0 then raise exception 'BAD_PHASE'; end if;
  if auth.uid() is distinct from v_room.ask_order[v_room.ask_index + 1]
     and auth.uid() is distinct from v_room.master_uid
  then
    raise exception 'NOT_YOUR_TURN';
  end if;

  update public.rooms
  set ask_index = (v_room.ask_index + 1) % v_count
  where id = p_room_id;
end;
$$;

revoke execute on function private.shuffle_ask_order()     from public, anon, authenticated;
revoke execute on function public.pass_question(uuid)      from public, anon;
grant  execute on function public.pass_question(uuid)      to authenticated;
