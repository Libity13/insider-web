// รหัส error ที่ RPC ฝั่ง Postgres raise ออกมา (ดู migration) → map เป็นข้อความใน locales: "error.<CODE>"

export const ERROR_CODES = [
  'NOT_SIGNED_IN',
  'ROOM_NOT_FOUND',
  'NOT_MEMBER',
  'NOT_HOST',
  'NOT_MASTER',
  'BAD_PHASE',
  'NOT_ENOUGH_PLAYERS',
  'ROOM_FULL',
  'ROUND_IN_PROGRESS',
  'NICKNAME_INVALID',
  'NICKNAME_TAKEN',
  'WORD_INVALID',
  'TIME_UP',
  'TOO_EARLY',
  'INVALID_TARGET',
  'SETTINGS_INVALID',
  'HOST_CANNOT_LEAVE',
  'CODE_ALLOCATION_FAILED',
  'NOT_COMMON',
  'ALREADY_ACCUSED',
  'NOT_YOUR_TURN',
  'MASTER_CANNOT_VOTE',
  'ALREADY_VOTED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number] | 'NETWORK' | 'UNKNOWN';

export class GameError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'GameError';
    this.code = code;
  }
}

export function toGameError(err: unknown): GameError {
  if (err instanceof GameError) return err;

  const message =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err);

  if ((ERROR_CODES as readonly string[]).includes(message)) {
    return new GameError(message as ErrorCode, message);
  }
  if (/fetch|network|Failed to fetch/i.test(message)) {
    return new GameError('NETWORK', message);
  }
  return new GameError('UNKNOWN', message);
}
