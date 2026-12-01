// นาฬิกาแต่ละเครื่องไม่ตรงกัน → เทียบกับเวลา server แล้วใช้ serverNow() แทน Date.now()
// เวลาที่เกี่ยวกับห้อง (phase_ends_at) ต้องคิดด้วย serverNow() เสมอ

import { rpc } from './rpc';

let offsetMs = 0;

export async function syncServerClock(): Promise<number> {
  const t0 = Date.now();
  const serverIso = await rpc.getServerTime();
  const t1 = Date.now();
  offsetMs = new Date(serverIso).getTime() - (t0 + t1) / 2;
  return offsetMs;
}

export const serverNow = (): number => Date.now() + offsetMs;
