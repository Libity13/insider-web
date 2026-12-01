import { lazy, Suspense, useCallback, useState } from 'react';
import { HomeScreen } from './screens/HomeScreen';
// โหลดเมื่อเข้าโหมดนั้นจริง — หน้าแรกเบา และโหมดเครื่องเดียวไม่ต้องโหลด Supabase
const MultiplayerGame = lazy(() => import('./screens/multiplayer/MultiplayerGame').then((m) => ({ default: m.MultiplayerGame })));
const LocalGame = lazy(() => import('./screens/local/LocalGame').then((m) => ({ default: m.LocalGame })));

type View =
  | { kind: 'HOME' }
  | { kind: 'MULTIPLAYER'; roomId: string }
  | { kind: 'PASS_AND_PLAY' };

const ROOM_KEY = 'insider.roomId'; // กลับเข้าห้องเดิมหลัง refresh

function initialView(): View {
  const roomId = sessionStorage.getItem(ROOM_KEY);
  return roomId ? { kind: 'MULTIPLAYER', roomId } : { kind: 'HOME' };
}

export default function App() {
  const [view, setView] = useState<View>(initialView);
  const inviteCode = new URLSearchParams(window.location.search).get('room') ?? '';

  const enterRoom = useCallback((roomId: string) => {
    sessionStorage.setItem(ROOM_KEY, roomId);
    setView({ kind: 'MULTIPLAYER', roomId });
  }, []);

  const goHome = useCallback(() => {
    sessionStorage.removeItem(ROOM_KEY);
    setView({ kind: 'HOME' });
  }, []);

  return (
    <main className="min-h-dvh">
      {view.kind === 'HOME' && (
        <HomeScreen
          initialCode={inviteCode.toUpperCase()}
          onEnterRoom={enterRoom}
          onPassAndPlay={() => setView({ kind: 'PASS_AND_PLAY' })}
        />
      )}
      <Suspense fallback={null}>
        {view.kind === 'MULTIPLAYER' && <MultiplayerGame roomId={view.roomId} onExit={goHome} />}
        {view.kind === 'PASS_AND_PLAY' && <LocalGame onExit={goHome} />}
      </Suspense>
    </main>
  );
}
