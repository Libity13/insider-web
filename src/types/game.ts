// ชนิดข้อมูลกลางของเกม — ต้องตรงกับ schema ใน supabase/migrations/*_insider.sql

export type PlayMode = 'MULTIPLAYER' | 'PASS_AND_PLAY';
export type Language = 'th' | 'en';
export type Role = 'MASTER' | 'INSIDER' | 'COMMON';
export type Outcome = 'NOT_GUESSED' | 'INSIDER_CAUGHT' | 'INSIDER_WINS';

/** เฟสของห้อง (โหมดแยกเครื่อง) */
/** REMOTE = เครื่องใครเครื่องมัน (สุ่มลำดับ + ปุ่มถามแล้ว), IN_PERSON = นั่งต่อหน้ากัน (Host เรียงลำดับเอง) */
export type PlayStyle = 'REMOTE' | 'IN_PERSON';

export type Phase = 'LOBBY' | 'WORD_SELECT' | 'GUESSING' | 'VOTING' | 'RESULT' | 'CLOSED';

export interface GameSettings {
  guessingTimeSec: number;      // 60–900
  timeoutVotingSec: number;     // เวลาโหวตเมื่อหมดเวลาทายคำ (ไม่มีใครทายถูก) 30–600 — Host เลือก
  insiderCount: 1 | 2;          // 2 คนได้เมื่อผู้เล่น >= TWO_INSIDERS_MIN_PLAYERS
  hideInsiderCount: boolean;    // สุ่ม 1 หรือ 2 คน (เมื่อผู้เล่นพอ)
  manualStartTimer: boolean;    // Master กดเริ่มจับเวลาเอง
  playStyle: PlayStyle;         // โหมดแยกเครื่องเท่านั้น
  selectedCategories: string[]; // id หมวดใน data/words/*.json
  language: Language;
}

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15; // ต้องตรงกับ join_room (SQL)
export const TWO_INSIDERS_MIN_PLAYERS = 7;
export const MIN_VOTING_SEC = 30;

export const DEFAULT_SETTINGS: GameSettings = {
  guessingTimeSec: 300,
  timeoutVotingSec: 120,
  insiderCount: 1,
  hideInsiderCount: false,
  manualStartTimer: false,
  playStyle: 'REMOTE',
  selectedCategories: ['objects', 'food', 'places', 'animals'],
  language: 'th',
};

// ---------- แถวจาก Supabase ----------

export interface Room {
  id: string;
  code: string;
  host_uid: string;
  phase: Phase;
  settings: GameSettings;
  round_no: number;
  master_uid: string | null;
  master_queue: string[];
  guesser_uid: string | null;
  guess_started_at: string | null;
  phase_ends_at: string | null;
  outcome: Outcome | null;
  revealed_word: string | null;
  ask_order: string[];   // ลำดับคนถาม Master ของตานี้ (สุ่มตอนเข้า GUESSING)
  ask_index: number;     // ตำแหน่งคนที่ถึงตาถาม
  seat_order: string[];  // ลำดับถามที่ Host เรียง (โหมดต่อหน้า) — อาจไม่ครบ ใช้ผ่าน effectiveSeatOrder()
  created_at: string;
  updated_at: string;
}

export interface RoomPlayer {
  room_id: string;
  user_uid: string;
  nickname: string;
  has_voted: boolean;
  revealed_role: Role | null;   // null จนถึง RESULT
  accused_uid: string | null;    // คนที่ผู้เล่นนี้ชี้ว่าเป็น Insider ในตานี้ (house rule)
  accused_correct: boolean | null;
  joined_at: string;
}

/** อ่านได้เฉพาะแถวของตัวเอง (RLS) */
export interface PlayerSecret {
  role: Role;
  secret_word: string | null;
}

/** ระหว่างโหวตเห็นแค่ของตัวเอง, ตอน RESULT เห็นทั้งหมด */
export interface Vote {
  room_id: string;
  round_no: number;
  voter_uid: string;
  target_uid: string | null;   // null = ไม่ประสงค์ลงคะแนน
  voted_at: string;
}
