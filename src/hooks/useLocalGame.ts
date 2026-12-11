// โหมดเครื่องเดียว (Pass & Play) — ไม่ใช้เน็ต/DB เลย
//
// SETUP → WORD_SELECT (ส่งเครื่องให้ Master พิมพ์/สุ่มคำ)
//       → ROLE_REVEAL (ส่งต่อทีละคน ยกเว้น Master)
//       → GUESSING → VOTING → RESULT → (startRound อีกตา)

import { useCallback, useMemo, useReducer } from 'react';
import { assignRoles, nextMaster, tallyVotes, votingDurationMs } from '../game/rules';
import {
  DEFAULT_SETTINGS,
  EXTEND_MAX,
  EXTEND_SEC,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type GameSettings,
  type Outcome,
  type Role,
} from '../types/game';

export type LocalPhase = 'SETUP' | 'WORD_SELECT' | 'ROLE_REVEAL' | 'GUESSING' | 'VOTING' | 'RESULT';

export interface LocalPlayer {
  id: string;
  name: string;
}

export interface LocalRound {
  masterId: string;
  word: string | null;
  roles: Record<string, Role>;
  revealOrder: string[]; // ทุกคนยกเว้น Master
  revealIndex: number;
  guessStartedAt: number | null;
  endsAt: number | null;
  extendCount: number; // ทดเวลาไปแล้วกี่ครั้งในตานี้
  guesserId: string | null;
  votes: Record<string, string | null>; // voterId → targetId (null = ไม่ประสงค์ลงคะแนน)
  outcome: Outcome | null;
}

export interface LocalState {
  phase: LocalPhase;
  players: LocalPlayer[];
  settings: GameSettings;
  masterQueue: string[];
  lastMasterId: string | null;
  usedWords: string[];
  round: LocalRound | null;
}

type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<GameSettings> }
  | { type: 'START_ROUND' }
  | { type: 'SKIP_MASTER' }
  | { type: 'SUBMIT_WORD'; word: string; now: number }
  | { type: 'NEXT_REVEAL'; now: number }
  | { type: 'START_TIMER'; now: number }
  | { type: 'EXTEND_TIME'; now: number }
  | { type: 'MARK_GUESSED'; guesserId: string; now: number }
  | { type: 'CAST_VOTE'; voterId: string; targetId: string | null }
  | { type: 'FINISH' }
  | { type: 'BACK_TO_SETUP' };

const initialState: LocalState = {
  phase: 'SETUP',
  players: [],
  settings: DEFAULT_SETTINGS,
  masterQueue: [],
  lastMasterId: null,
  usedWords: [],
  round: null,
};

function startTimer(round: LocalRound, settings: GameSettings, now: number): LocalRound {
  return { ...round, guessStartedAt: now, endsAt: now + settings.guessingTimeSec * 1000 };
}

function reducer(state: LocalState, action: Action): LocalState {
  switch (action.type) {
    case 'ADD_PLAYER': {
      const name = action.name.trim();
      if (state.phase !== 'SETUP' || !name || state.players.length >= MAX_PLAYERS) return state;
      if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return state;
      return { ...state, players: [...state.players, { id: crypto.randomUUID(), name }] };
    }
    case 'REMOVE_PLAYER':
      if (state.phase !== 'SETUP') return state;
      return {
        ...state,
        players: state.players.filter((p) => p.id !== action.id),
        masterQueue: state.masterQueue.filter((id) => id !== action.id),
      };

    case 'UPDATE_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.settings } };

    case 'START_ROUND':
    case 'SKIP_MASTER': {
      if (state.players.length < MIN_PLAYERS) return state;
      if (action.type === 'START_ROUND' && state.phase !== 'SETUP' && state.phase !== 'RESULT') return state;
      if (action.type === 'SKIP_MASTER' && state.phase !== 'WORD_SELECT') return state;

      const ids = state.players.map((p) => p.id);
      const { masterId, queue } = nextMaster(ids, state.masterQueue, state.round?.masterId ?? state.lastMasterId);
      return {
        ...state,
        phase: 'WORD_SELECT',
        masterQueue: queue,
        lastMasterId: masterId,
        round: {
          masterId,
          word: null,
          roles: {},
          revealOrder: [],
          revealIndex: 0,
          guessStartedAt: null,
          endsAt: null,
          extendCount: 0,
          guesserId: null,
          votes: {},
          outcome: null,
        },
      };
    }

    case 'SUBMIT_WORD': {
      const word = action.word.trim();
      if (state.phase !== 'WORD_SELECT' || !state.round || !word) return state;
      const ids = state.players.map((p) => p.id);
      const roles = assignRoles(ids, state.round.masterId, state.settings);
      return {
        ...state,
        phase: 'ROLE_REVEAL',
        usedWords: [...state.usedWords, word],
        round: {
          ...state.round,
          word,
          roles,
          revealOrder: ids.filter((id) => id !== state.round!.masterId),
          revealIndex: 0,
        },
      };
    }

    case 'NEXT_REVEAL': {
      if (state.phase !== 'ROLE_REVEAL' || !state.round) return state;
      const nextIndex = state.round.revealIndex + 1;
      if (nextIndex < state.round.revealOrder.length) {
        return { ...state, round: { ...state.round, revealIndex: nextIndex } };
      }
      const round = state.settings.manualStartTimer
        ? state.round
        : startTimer(state.round, state.settings, action.now);
      return { ...state, phase: 'GUESSING', round };
    }

    case 'START_TIMER':
      if (state.phase !== 'GUESSING' || !state.round || state.round.guessStartedAt != null) return state;
      return { ...state, round: startTimer(state.round, state.settings, action.now) };

    // ทดเวลาแบบไล่เลเวล (house rule): ครั้งที่ n ได้ 30 × n วิ สูงสุด 3 ครั้ง — ตรงกับ extend_time ใน SQL
    case 'EXTEND_TIME': {
      const r = state.round;
      if (state.phase !== 'GUESSING' || !r || r.endsAt == null || action.now >= r.endsAt || r.extendCount >= EXTEND_MAX) return state;
      const extendCount = r.extendCount + 1;
      return { ...state, round: { ...r, extendCount, endsAt: r.endsAt + EXTEND_SEC * extendCount * 1000 } };
    }

    case 'MARK_GUESSED': {
      const r = state.round;
      if (state.phase !== 'GUESSING' || !r || r.guessStartedAt == null || r.endsAt == null) return state;
      if (action.guesserId === r.masterId || action.now > r.endsAt) return state;
      return {
        ...state,
        phase: 'VOTING',
        round: {
          ...r,
          guesserId: action.guesserId,
          endsAt: action.now + votingDurationMs(r.guessStartedAt, action.now, r.endsAt),
        },
      };
    }

    case 'CAST_VOTE': {
      const r = state.round;
      if (state.phase !== 'VOTING' || !r) return state;
      if (action.targetId !== null && (action.targetId === action.voterId || action.targetId === r.masterId)) return state;
      return { ...state, round: { ...r, votes: { ...r.votes, [action.voterId]: action.targetId } } };
    }

    case 'FINISH': {
      const r = state.round;
      if (!r || (state.phase !== 'GUESSING' && state.phase !== 'VOTING')) return state;
      // house rule: หมดเวลาโดยทายคำไม่ถูก → เฉลยทันที ชาวบ้านชนะ ไม่ต้องโหวต — ตรงกับ finish_round ใน SQL
      if (state.phase === 'GUESSING') {
        if (r.endsAt == null) return state; // ยังไม่เริ่มจับเวลา
        return { ...state, phase: 'RESULT', round: { ...r, outcome: 'NOT_GUESSED' } };
      }
      return { ...state, phase: 'RESULT', round: { ...r, outcome: tallyVotes(r.votes, r.roles) } };
    }

    case 'BACK_TO_SETUP':
      return { ...state, phase: 'SETUP', round: null };
  }
}

export function useLocalGame() {
  const [state, dispatch] = useReducer(reducer, initialState);

  const actions = useMemo(
    () => ({
      addPlayer: (name: string) => dispatch({ type: 'ADD_PLAYER', name }),
      removePlayer: (id: string) => dispatch({ type: 'REMOVE_PLAYER', id }),
      updateSettings: (settings: Partial<GameSettings>) => dispatch({ type: 'UPDATE_SETTINGS', settings }),
      startRound: () => dispatch({ type: 'START_ROUND' }),
      skipMaster: () => dispatch({ type: 'SKIP_MASTER' }),
      submitWord: (word: string) => dispatch({ type: 'SUBMIT_WORD', word, now: Date.now() }),
      nextReveal: () => dispatch({ type: 'NEXT_REVEAL', now: Date.now() }),
      startTimer: () => dispatch({ type: 'START_TIMER', now: Date.now() }),
      extendTime: () => dispatch({ type: 'EXTEND_TIME', now: Date.now() }),
      markGuessed: (guesserId: string) => dispatch({ type: 'MARK_GUESSED', guesserId, now: Date.now() }),
      castVote: (voterId: string, targetId: string | null) => dispatch({ type: 'CAST_VOTE', voterId, targetId }),
      finish: () => dispatch({ type: 'FINISH' }),
      backToSetup: () => dispatch({ type: 'BACK_TO_SETUP' }),
    }),
    [],
  );

  const playerName = useCallback(
    (id: string | null | undefined) => state.players.find((p) => p.id === id)?.name ?? '',
    [state.players],
  );

  return { state, actions, playerName };
}

export type LocalGame = ReturnType<typeof useLocalGame>;
