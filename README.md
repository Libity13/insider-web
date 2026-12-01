# Insider · จอมบงการ

เว็บแอปเกมปาร์ตี้ Insider สำหรับมือถือ เล่นได้ทั้งแบบ **แยกเครื่อง** (เข้าห้องด้วยรหัส) และ **เครื่องเดียว** (ส่งต่อมือถือ) ไม่ต้องสมัครสมาชิก

React 19 · TypeScript · Vite · Tailwind v4 · shadcn/ui · Supabase

## เริ่มต้น

```bash
npm install
cp .env.example .env      # ใส่ VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm run dev
```

ฝั่ง Supabase:
1. เปิด **Anonymous Sign-Ins** (Authentication → Sign In / Providers)
2. รัน `supabase/migrations/20261130000000_insider.sql` ใน SQL Editor

โหมดเครื่องเดียวใช้ได้ทันทีโดยไม่ต้องตั้ง Supabase

## คำสั่ง

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | dev server |
| `npm run build` | typecheck + build |
| `npm run typecheck` | เช็ก TypeScript |
| `npm run check:data` | เช็กไฟล์คำศัพท์และข้อความ UI |
| `npm run preview` | เปิดไฟล์ production ใน `dist/` ดูบนเครื่อง |

## Deploy

เว็บเป็น static ล้วน (ไม่มีเซิร์ฟเวอร์ของตัวเอง) — โฮสต์ฟรีได้ที่ Vercel, Netlify หรือ Cloudflare Pages

| ตั้งค่า | ค่า |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (ค่าเดียวกับใน `.env`) |

- ค่า `VITE_*` ถูกฝังลงไฟล์ตอน build — แก้ค่าแล้วต้อง build/deploy ใหม่
- ใส่ได้แค่ anon/publishable key เท่านั้น ห้ามใส่ `service_role` / secret key (ทุกคนที่เปิดเว็บอ่านได้)
- ไม่ต้องตั้ง rewrite: แอปมีหน้าเดียว ลิงก์เชิญใช้ query string (`/?room=ABCD`)

ก่อนแชร์ลิงก์สาธารณะ:
1. **Supabase → Authentication → Attack Protection:** เปิด CAPTCHA (ต้องเพิ่ม Turnstile ในโค้ดก่อน ไม่งั้นทุกคนล็อกอินไม่ได้)
2. **Supabase → Database → Extensions:** เปิด `pg_cron` แล้วรันบล็อกท้ายไฟล์ migration เพื่อล้างห้องเก่าอัตโนมัติ
3. แผน Free ของ Supabase จะ **หยุดโปรเจกต์ชั่วคราวเมื่อไม่มีคนใช้ 7 วัน** — เข้า Dashboard กด Restore เพื่อเปิดใหม่

## เอกสาร

อ่าน **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** ก่อนเริ่ม dev — กติกา, flow, schema, สิทธิ์, RPC และงานที่เหลือ

## หลักสำคัญ

- Host (คนสร้างห้อง) **ไม่เห็นคำ** — เห็นได้เฉพาะ Master และ Insider ของตานั้น
- Master สุ่มหมุนเวียนทุกตา
- client อ่านอย่างเดียว ทุกการเปลี่ยนแปลงผ่าน `src/lib/rpc.ts`
- กติกาอยู่ 2 ที่ที่ต้องตรงกัน: SQL (`private.resolve_round` ฯลฯ) และ `src/game/rules.ts`
