// กติกาแบบ pure function — ใช้ในโหมดเครื่องเดียว และต้อง "ตรงกับ" logic ใน SQL
// (private.pick_next_master / submit_secret_word / private.resolve_round)

import {
  MIN_VOTING_SEC,
  TWO_INSIDERS_MIN_PLAYERS,
  type GameSettings,
  type Outcome,
  type Role,
} from '../types/game';

export function shuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * หยิบ Master คนถัดไป: ใช้คิวเดิมก่อน (ตัดคนที่ออกไปแล้ว)
 * คิวหมด → สับใหม่ โดยคนที่เพิ่งเป็น Master ไปอยู่ท้ายสุด (ไม่ซ้ำติดกัน)
 */
export function nextMaster(
  playerIds: readonly string[],
  queue: readonly string[],
  lastMasterId: string | null,
): { masterId: string; queue: string[] } {
  let q = queue.filter((id) => playerIds.includes(id));
  if (q.length === 0) {
    const others = shuffle(playerIds.filter((id) => id !== lastMasterId));
    q = lastMasterId && playerIds.includes(lastMasterId) ? [...others, lastMasterId] : others;
  }
  const [masterId, ...rest] = q;
  return { masterId, queue: rest };
}

export function insiderCountFor(totalPlayers: number, settings: GameSettings): number {
  if (totalPlayers < TWO_INSIDERS_MIN_PLAYERS) return 1;
  if (settings.hideInsiderCount) return 1 + Math.floor(Math.random() * 2);
  return settings.insiderCount;
}

export function assignRoles(
  playerIds: readonly string[],
  masterId: string,
  settings: GameSettings,
): Record<string, Role> {
  const others = shuffle(playerIds.filter((id) => id !== masterId));
  const insiders = insiderCountFor(playerIds.length, settings);
  const roles: Record<string, Role> = { [masterId]: 'MASTER' };
  others.forEach((id, i) => {
    roles[id] = i < insiders ? 'INSIDER' : 'COMMON';
  });
  return roles;
}

/** เวลาโหวต = เวลาที่ใช้ทายไป (พลิกนาฬิกาทราย) ขั้นต่ำ MIN_VOTING_SEC */
export function votingDurationMs(guessStartedAt: number, guessedAt: number, guessEndsAt: number): number {
  const elapsed = Math.min(guessedAt, guessEndsAt) - guessStartedAt;
  return Math.max(elapsed, MIN_VOTING_SEC * 1000);
}

/** หมดเวลาทายคำ (ไม่มีใครทายถูก) → โหวตตามเวลาที่ Host ตั้ง (house rule — ตรงกับ finish_round ใน SQL) */
export function timeoutVotingMs(settings: GameSettings): number {
  return (settings.timeoutVotingSec ?? 120) * 1000;
}

/**
 * คนที่ได้โหวตสูงสุด (ไม่เสมอ) เป็น Insider → INSIDER_CAUGHT
 * เสมอ / ไม่มีโหวต → INSIDER_WINS (house rule — ต้องแก้คู่กับ SQL)
 */
export function tallyVotes(votes: Record<string, string | null>, roles: Record<string, Role>): Outcome {
  const counts = new Map<string, number>();
  // null = ไม่ประสงค์ลงคะแนน → ไม่นับให้ใคร (ตรงกับ resolve_round ใน SQL)
  for (const target of Object.values(votes)) {
    if (target !== null) counts.set(target, (counts.get(target) ?? 0) + 1);
  }

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) return 'INSIDER_WINS';

  const [top, second] = sorted;
  const isUnique = !second || top[1] > second[1];
  return isUnique && roles[top[0]] === 'INSIDER' ? 'INSIDER_CAUGHT' : 'INSIDER_WINS';
}
