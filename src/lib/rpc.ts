// Typed wrappers ของ RPC ทั้งหมด — client ไม่เขียนตารางตรง ๆ ทุกการเปลี่ยนแปลงผ่านไฟล์นี้

import { supabase } from './supabase';
import { toGameError } from './errors';
import type { GameSettings } from '../types/game';

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toGameError(error);
  return data as T;
}

export const rpc = {
  // ---------- ห้อง ----------
  createRoom: (nickname: string) =>
    call<{ room_id: string; code: string }>('create_room', { p_nickname: nickname }),

  joinRoom: (code: string, nickname: string) =>
    call<string>('join_room', { p_code: code, p_nickname: nickname }),

  leaveRoom: (roomId: string) => call<void>('leave_room', { p_room_id: roomId }),

  kickPlayer: (roomId: string, userUid: string) =>
    call<void>('kick_player', { p_room_id: roomId, p_user_uid: userUid }),

  transferHost: (roomId: string, newHostUid: string) =>
    call<void>('transfer_host', { p_room_id: roomId, p_new_host_uid: newHostUid }),

  /** Host เลิกเล่น → ห้องเป็น CLOSED, ความลับถูกลบทันที */
  disbandRoom: (roomId: string) => call<void>('disband_room', { p_room_id: roomId }),

  updateSettings: (roomId: string, settings: Partial<GameSettings>) =>
    call<void>('update_settings', { p_room_id: roomId, p_settings: settings }),

  // ---------- ตาเกม ----------
  /** Host: เริ่มตา → ระบบเลือก Master → WORD_SELECT */
  startRound: (roomId: string) => call<void>('start_round', { p_room_id: roomId }),

  /** Host: ข้าม Master ที่ไม่ว่าง (เฉพาะ WORD_SELECT) */
  skipMaster: (roomId: string) => call<void>('skip_master', { p_room_id: roomId }),

  /** Master: ส่งคำ → สุ่ม Insider + แจกคำ → GUESSING */
  submitSecretWord: (roomId: string, word: string) =>
    call<void>('submit_secret_word', { p_room_id: roomId, p_secret_word: word }),

  /** Master: เริ่มจับเวลา (เมื่อเปิด manualStartTimer) */
  startGuessTimer: (roomId: string) => call<void>('start_guess_timer', { p_room_id: roomId }),

  /** Master: มีคนทายถูก → VOTING */
  markWordGuessed: (roomId: string, guesserUid: string) =>
    call<void>('mark_word_guessed', { p_room_id: roomId, p_guesser_uid: guesserUid }),

  /** ทุกคน: โหวต (เปลี่ยนใจได้จนหมดเวลา) */
  /** targetUid = null → ไม่ประสงค์ลงคะแนน (นับว่าโหวตแล้ว แต่ไม่ให้คะแนนใคร) */
  castVote: (roomId: string, targetUid: string | null) =>
    call<void>('cast_vote', { p_room_id: roomId, p_target_uid: targetUid }),

  /** Master: ทดเวลาทายคำตามเลเวล (+30 / +60 / +90 วิ) สูงสุด 3 ครั้งต่อตา */
  extendTime: (roomId: string) => call<void>('extend_time', { p_room_id: roomId }),

  /** Host: เรียงลำดับคนถาม (โหมดนั่งต่อหน้ากัน) */
  setSeatOrder: (roomId: string, order: string[]) =>
    call<void>('set_seat_order', { p_room_id: roomId, p_order: order }),

  /** คนที่ถึงตากด "ถามแล้ว" / Master กด "ข้ามคนนี้" → ตาถามเลื่อนไปคนถัดไป */
  passQuestion: (roomId: string) => call<void>('pass_question', { p_room_id: roomId }),

  /** ชาวบ้าน: ชี้ตัว Insider ระหว่างทายคำ (ครั้งเดียวต่อตาทั้งวง) → true ถ้าชี้ถูก */
  accuseInsider: (roomId: string, targetUid: string) =>
    call<boolean>('accuse_insider', { p_room_id: roomId, p_target_uid: targetUid }),

  /** ใครก็เรียกได้เมื่อนาฬิกาหมด — idempotent, ก่อนเวลาจะได้ TOO_EARLY */
  finishRound: (roomId: string) => call<void>('finish_round', { p_room_id: roomId }),

  /** Host: ยกเลิกตา (ไม่เปิดเฉลย) */
  cancelRound: (roomId: string) => call<void>('cancel_round', { p_room_id: roomId }),

  getServerTime: () => call<string>('get_server_time'),
};
