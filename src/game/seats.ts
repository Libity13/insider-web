// ลำดับคนถาม Master (โหมดแยกเครื่อง)

import type { Room, RoomPlayer } from '../types/game';

/**
 * ลำดับที่นั่งที่ใช้จริง: ตามที่ Host เรียง (rooms.seat_order) — ตัดคนที่ออกไปแล้ว
 * และต่อท้ายคนที่ยังไม่ถูกเรียง (เช่นเพิ่งเข้าห้อง) ตามลำดับเข้าห้อง
 */
export function effectiveSeatOrder(room: Pick<Room, 'seat_order'>, players: readonly RoomPlayer[]): string[] {
  const present = new Set(players.map((p) => p.user_uid));
  const arranged = (room.seat_order ?? []).filter((uid) => present.has(uid));
  const rest = players.map((p) => p.user_uid).filter((uid) => !arranged.includes(uid));
  return [...arranged, ...rest];
}

/** ลำดับถามของตานี้ในโหมดนั่งต่อหน้ากัน = ลำดับที่นั่ง ข้าม Master */
export function inPersonAskOrder(room: Pick<Room, 'seat_order' | 'master_uid'>, players: readonly RoomPlayer[]): string[] {
  return effectiveSeatOrder(room, players).filter((uid) => uid !== room.master_uid);
}
