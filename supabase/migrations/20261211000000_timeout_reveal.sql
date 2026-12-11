-- =====================================================================
-- House rule (ตกลงกับวง 10–11 ธ.ค. 2026): หมดเวลาโดยทายคำไม่ถูก → เฉลยทันที ไม่ต้องโหวต
--
--   * ผล = NOT_GUESSED ซึ่งตอนนี้แปลว่า "ชาวบ้านชนะ" (Insider + Master หมดแก้ว)
--     แทนกติกาใน 20261202000000_timeout_vote.sql (หมดเวลาแล้วโหวตต่อ)
--   * settings.timeoutVotingSec ไม่ถูกใช้แล้ว — คงไว้ใน settings เพื่อไม่ให้ห้องเก่า/แอปเก่าพัง
--   * หมดเวลาโหวต → สรุปผลโหวตเหมือนเดิม
--
-- บทลงโทษ (ใครกิน) เป็นข้อความฝั่งแอป: penalty.* ใน src/data/locales
-- ต้องตรงกับ FINISH ใน src/hooks/useLocalGame.ts
-- รันใน Supabase SQL Editor หลัง 20261208000000_play_style_seats.sql
-- =====================================================================

create or replace function public.finish_round(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms := private.lock_room(p_room_id);
begin
  if v_room.phase = 'RESULT' then
    return;
  end if;

  -- เปิดเฉลยได้เฉพาะเมื่อถึงเวลาจริง (กันกดจบเพื่อแอบดู)
  if v_room.phase not in ('GUESSING','VOTING')
     or v_room.phase_ends_at is null
     or now() < v_room.phase_ends_at
  then
    raise exception 'TOO_EARLY';
  end if;

  if v_room.phase = 'GUESSING' then
    perform private.reveal_round(p_room_id, 'NOT_GUESSED');
  else
    perform private.resolve_round(p_room_id);
  end if;
end;
$$;
