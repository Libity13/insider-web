// State + Realtime ของห้อง (โหมดแยกเครื่อง)
//
// แหล่งข้อมูล:
//   rooms           → Realtime (UPDATE)
//   room_players    → refetch ทุกครั้งที่ rooms หรือ room_players เปลี่ยน
//                     (Realtime DELETE event กรองด้วย filter ไม่ได้ แต่ทุกการลบผู้เล่น
//                      จะ update rooms.master_queue ด้วย จึงจับได้จาก rooms)
//   player_secrets  → ดึงเองเมื่อเข้า GUESSING / VOTING / RESULT ของตาใหม่ (RLS ให้แค่แถวตัวเอง)
//   votes           → ดึงเฉพาะตอน RESULT

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { rpc } from '../lib/rpc';
import { serverNow, syncServerClock } from '../lib/serverClock';
import { toGameError, type GameError } from '../lib/errors';
import { useCountdown } from './useCountdown';
import type { GameSettings, PlayerSecret, Room, RoomPlayer, Vote } from '../types/game';

const FINISH_RETRY_MS = 1000;
const FINISH_MAX_RETRIES = 10;
/** โดนเตะแล้ว RLS ตัดสิทธิ์อ่านห้องทันที → Realtime ไม่ส่งอะไรมาอีก ต้อง poll เพื่อรู้ตัว */
const POLL_MS = 10_000;

export function useMultiplayerRoom(roomId: string | null, userId: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [secret, setSecret] = useState<PlayerSecret | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<GameError | null>(null);

  // ---------- fetchers ----------
  const fetchRoom = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase.from('rooms').select('*').eq('id', roomId).maybeSingle();
    if (error) throw toGameError(error);
    setRoom((data as Room | null) ?? null);
  }, [roomId]);

  const fetchPlayers = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('room_players')
      .select('*')
      .eq('room_id', roomId)
      .order('joined_at');
    if (error) throw toGameError(error);
    setPlayers((data as RoomPlayer[]) ?? []);
  }, [roomId]);

  const fetchSecret = useCallback(async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('player_secrets')
      .select('role, secret_word')
      .eq('room_id', roomId)
      .maybeSingle();
    if (error) throw toGameError(error);
    setSecret((data as PlayerSecret | null) ?? null);
  }, [roomId]);

  const fetchVotes = useCallback(async (roundNo: number) => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('votes')
      .select('*')
      .eq('room_id', roomId)
      .eq('round_no', roundNo);
    if (error) throw toGameError(error);
    setVotes((data as Vote[]) ?? []);
  }, [roomId]);

  // ---------- initial load + realtime ----------
  useEffect(() => {
    if (!roomId || !userId) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        await Promise.all([syncServerClock(), fetchRoom(), fetchPlayers()]);
      } catch (e) {
        if (!cancelled) setError(toGameError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          setRoom(payload.new as Room);
          void fetchPlayers().catch((e) => setError(toGameError(e)));
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` },
        () => void fetchPlayers().catch((e) => setError(toGameError(e))),
      )
      .subscribe((status) => {
        // กลับมาออนไลน์ → ดึงใหม่ทั้งหมด กันพลาด event ระหว่างหลุด
        if (status === 'SUBSCRIBED') {
          void Promise.all([fetchRoom(), fetchPlayers()]).catch((e) => setError(toGameError(e)));
        }
      });

    // ตาข่ายกันพลาด: โดนเตะ / ห้องถูกลบโดย cron ไม่มี event มาถึงเครื่องนี้
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void Promise.all([fetchRoom(), fetchPlayers()]).catch(() => undefined);
    }, POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [roomId, userId, fetchRoom, fetchPlayers]);

  // ---------- secret / votes ตามเฟส ----------
  const phase = room?.phase;
  const roundNo = room?.round_no;

  useEffect(() => {
    if (!phase || roundNo == null) return;
    if (phase === 'GUESSING' || phase === 'VOTING' || phase === 'RESULT') {
      void fetchSecret().catch((e) => setError(toGameError(e)));
    } else {
      setSecret(null);
    }
    if (phase === 'RESULT') {
      void fetchVotes(roundNo).catch((e) => setError(toGameError(e)));
    } else {
      setVotes([]);
    }
  }, [phase, roundNo, fetchSecret, fetchVotes]);

  // ---------- timer + auto finish ----------
  const phaseEndsAt = room?.phase_ends_at ?? null;
  const { remainingMs, isExpired } = useCountdown(phaseEndsAt, serverNow);
  // นาฬิกาเครื่องเราอาจเร็วกว่า server เล็กน้อย (offset คลาดได้ ~ครึ่งของ round-trip)
  // → finish_round ได้ TOO_EARLY ต้องลองใหม่ ไม่งั้นทุกเครื่องค้างที่ 0:00
  // หยุดเมื่อเปลี่ยนเฟส (Realtime ส่ง RESULT มา → cleanup) หรือครบจำนวนครั้ง
  useEffect(() => {
    if (!roomId || !isExpired || (phase !== 'GUESSING' && phase !== 'VOTING')) return;
    // ตอนเพิ่งเปลี่ยนเฟส (ทายคำ → โหวต) isExpired ยังค้างค่าเก่าหนึ่งจังหวะ — เช็กเวลาจบของเฟสปัจจุบันจริง
    if (!phaseEndsAt || new Date(phaseEndsAt).getTime() > serverNow()) return;
    let cancelled = false;
    let timer: number | undefined;

    const attempt = async (triesLeft: number) => {
      try {
        await rpc.finishRound(roomId);
      } catch (e) {
        const err = toGameError(e);
        if (err.code === 'TOO_EARLY' && triesLeft > 0 && !cancelled) {
          timer = window.setTimeout(() => void attempt(triesLeft - 1), FINISH_RETRY_MS);
        } else if (err.code !== 'TOO_EARLY' && err.code !== 'BAD_PHASE' && !cancelled) {
          setError(err);
        }
      }
    };
    void attempt(FINISH_MAX_RETRIES);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [roomId, isExpired, phase, phaseEndsAt]);

  // ---------- derived ----------
  const derived = useMemo(() => {
    const me = players.find((p) => p.user_uid === userId) ?? null;
    const master = players.find((p) => p.user_uid === room?.master_uid) ?? null;
    return {
      me,
      master,
      isHost: !!room && room.host_uid === userId,
      isMaster: !!room && room.master_uid === userId,
      isClosed: room?.phase === 'CLOSED',
      votedCount: players.filter((p) => p.has_voted).length,
    };
  }, [players, room, userId]);

  // ---------- actions ----------
  /** คืน true ถ้าสำเร็จ — error ไปแสดงที่ banner */
  const run = useCallback(async (fn: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(toGameError(e));
      return false;
    }
  }, []);

  const actions = useMemo(() => {
    const id = roomId ?? '';
    return {
      updateSettings: (s: Partial<GameSettings>) => run(() => rpc.updateSettings(id, s)),
      startRound: () => run(() => rpc.startRound(id)),
      skipMaster: () => run(() => rpc.skipMaster(id)),
      submitSecretWord: (word: string) => run(() => rpc.submitSecretWord(id, word)),
      startGuessTimer: () => run(() => rpc.startGuessTimer(id)),
      markWordGuessed: (guesserUid: string) => run(() => rpc.markWordGuessed(id, guesserUid)),
      extendTime: () => run(() => rpc.extendTime(id)),
      passQuestion: () => run(() => rpc.passQuestion(id)),
      setSeatOrder: (order: string[]) => run(() => rpc.setSeatOrder(id, order)),
      accuseInsider: (targetUid: string) => run(() => rpc.accuseInsider(id, targetUid)),
      castVote: (targetUid: string | null) => run(() => rpc.castVote(id, targetUid)),
      cancelRound: () => run(() => rpc.cancelRound(id)),
      kickPlayer: (uid: string) => run(() => rpc.kickPlayer(id, uid)),
      transferHost: (uid: string) => run(() => rpc.transferHost(id, uid)),
      leaveRoom: () => run(() => rpc.leaveRoom(id)),
      disbandRoom: () => run(() => rpc.disbandRoom(id)),
      clearError: () => setError(null),
    };
  }, [roomId, run]);

  return { room, players, secret, votes, loading, error, remainingMs, ...derived, actions };
}

export type MultiplayerGame = ReturnType<typeof useMultiplayerRoom>;
