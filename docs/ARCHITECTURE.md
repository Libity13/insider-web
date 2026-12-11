# Insider (จอมบงการ) — Architecture

เอกสารนี้คือ spec หลักของโปรเจกต์ ถ้าโค้ดกับเอกสารขัดกัน ให้แก้อย่างใดอย่างหนึ่งให้ตรงกันเสมอ

---

## 1. ภาพรวม

เว็บแอปเกม Insider เล่นบนมือถือ รองรับ 2 โหมด

| โหมด | ใช้เมื่อ | เบื้องหลัง |
|---|---|---|
| **แยกเครื่อง** (`MULTIPLAYER`) | ทุกคนใช้มือถือตัวเอง เข้าห้องด้วยรหัส 4 ตัว | Supabase: Anonymous Auth + Postgres RPC + Realtime |
| **เครื่องเดียว** (`PASS_AND_PLAY`) | มีมือถือเครื่องเดียว ส่งต่อกันดูบทบาท | state ในเครื่องล้วน ไม่ต้องใช้เน็ต |

Stack: React 19 + TypeScript + Vite + Tailwind v4 + Supabase (`@supabase/supabase-js` v2)

---

## 2. กติกาที่ระบบบังคับ

### บทบาท

| บทบาท | รู้คำ | เปิดเผยตัว | หน้าที่ |
|---|---|---|---|
| **Master** | ✅ | ✅ ทุกคนรู้ | ตอบ ใช่/ไม่ใช่/ไม่รู้, กดว่ามีคนทายถูก |
| **Insider** | ✅ | ❌ | นำให้ทายถูกโดยไม่โดนจับ |
| **ชาวบ้าน** | ❌ | — | ถามจนทายได้ แล้วหา Insider |

Master **ไม่รู้** ว่าใครเป็น Insider

### Host ≠ Master

- **Host** = คนสร้างห้อง เป็นผู้เล่นธรรมดา + สิทธิ์จัดการห้อง (ตั้งค่า, เริ่มตา, เตะ, ข้าม Master, ยกเลิกตา, ยุบห้อง)
- **Host ไม่เห็นคำ** ยกเว้นตาที่ตัวเองสุ่มได้เป็น Master หรือ Insider
- **Master** สุ่มหมุนเวียนทุกตา: สับคิวครั้งเดียว ทุกคนได้เป็นครบก่อนวนรอบใหม่ และไม่ซ้ำคนเดิมติดกัน
- เห็นคำได้เฉพาะ **Master และ Insider ของตานั้น**
- เลิกเล่น → **Host ยุบห้อง** (Host กด "ออกจากห้อง" ไม่ได้)

### ตัวเลข

| ค่า | ค่า | ที่อยู่ในโค้ด |
|---|---|---|
| ผู้เล่น | 4–15 คน (migration `20261208000000_play_style_seats.sql`) — Insider สูงสุด 2 | `MIN_PLAYERS`, `MAX_PLAYERS` |
| Insider 2 คน | เมื่อผู้เล่น ≥ 7 | `TWO_INSIDERS_MIN_PLAYERS` |
| เวลาทายคำ | 60–900 วิ (ค่าเริ่มต้น 300) | `settings.guessingTimeSec` |
| ทดเวลา | ครั้งที่ 1/2/3 = +30/+60/+90 วิ สูงสุด 3 ครั้งต่อตา | `EXTEND_SEC`, `EXTEND_MAX`, `extend_time` (SQL) |
| เวลาโหวต (มีคนทายถูก) | = เวลาที่ใช้ทายไป (พลิกนาฬิกาทราย) ขั้นต่ำ 30 วิ | `MIN_VOTING_SEC` |
| ชื่อเล่น | 1–20 ตัวอักษร ห้ามซ้ำในห้อง | |
| คำปริศนา | 1–50 ตัวอักษร | |

### การตัดสิน

- หมดเวลาโดยทายคำไม่ถูก → `NOT_GUESSED` = **ชาวบ้านชนะ เฉลยทันที ไม่ต้องโหวต** (house rule 10 ธ.ค. 2026, migration `20261211000000_timeout_reveal.sql`)
- **ใครกิน** (ข้อความ `penalty.<OUTCOME>` ใน locales แสดงที่หน้าเฉลย): `NOT_GUESSED` Insider + Master หมดแก้ว / `INSIDER_CAUGHT` Insider คนเดียว / `INSIDER_WINS` ชาวบ้าน
- โหวต: **Master ห้ามโหวต** (house rule, migration `20261203020000_master_no_vote.sql`) — คนอื่นโหวตได้ ห้ามโหวตตัวเองและ Master เปลี่ยนใจได้จนหมดเวลา
  โหวตครบ = ทุกคนยกเว้น Master → เฉลยทันที
- **ไม่ประสงค์ลงคะแนน** (house rule, migration `20261202010000_abstain_vote.sql`): `votes.target_uid = null` นับว่าโหวตแล้ว แต่ไม่นับคะแนนให้ใคร — งดทั้งหมด = ไม่มีโหวต
- คนที่ได้โหวตสูงสุด **ไม่เสมอ** และเป็น Insider → `INSIDER_CAUGHT` (Master + ชาวบ้านชนะ)
- นอกนั้น (จับผิดคน / เสมอ / ไม่มีโหวต) → `INSIDER_WINS`

> **House rule:** กติกาต้นฉบับมีขั้น "โหวตก่อนว่าคนทายถูกเป็น Insider หรือไม่" ยังไม่ได้ทำ
> ถ้าจะเพิ่มหรือแก้กติกาเสมอ ต้องแก้ **ทั้ง** `private.resolve_round` (SQL) และ `tallyVotes` (`src/game/rules.ts`)

---

## 3. Flow (โหมดแยกเครื่อง)

```
LOBBY ──host: start_round──▶ WORD_SELECT ──master: submit_secret_word──▶ GUESSING
  ▲                              │ host: skip_master (เปลี่ยน Master)       │
  │                              │                                          ├─ master: mark_word_guessed ─▶ VOTING
  │                                                                         │                                  │
  │                                                                         └─ หมดเวลา: finish_round ─▶ RESULT (NOT_GUESSED)
  │                                                                                                            │ โหวตครบ / หมดเวลา
  │                                                                                                    ▼       ▼
  └──────────────── host: cancel_round (ไม่เปิดเฉลย) ◀── ระหว่างตา                                  RESULT ◀──┘
                                                                                                      │
                                                         host: start_round (ตาต่อไป) ◀────────────────┘
ทุกเฟส ── host: disband_room ──▶ CLOSED
```

- ถ้าผู้เล่นออก/โดนเตะ **ระหว่างตา** → ตานั้นถูกยกเลิกอัตโนมัติ (กลับ LOBBY ไม่เปิดเฉลย)
- เน็ตหลุดไม่ใช่การออก: `join_room` ด้วย user เดิมกลับเข้าได้ทุกเฟส
- ผู้เล่นใหม่เข้าได้เฉพาะ LOBBY / RESULT และถูกต่อท้ายคิว Master

---

## 4. ข้อมูล (Supabase)

ไฟล์: `supabase/migrations/20261130000000_insider.sql`

| ตาราง | เก็บอะไร | ใครอ่านได้ |
|---|---|---|
| `rooms` | สถานะห้อง, settings, master_uid, timer, outcome, revealed_word | สมาชิกห้อง |
| `room_players` | ชื่อเล่น, has_voted, revealed_role | สมาชิกห้อง |
| `player_secrets` | role + secret_word ของแต่ละคน | **เจ้าของแถวเท่านั้น** |
| `votes` | ใครโหวตใคร | ของตัวเอง / ทั้งหมดเมื่อ RESULT |

ฟิลด์ที่ "ว่างจนถึง RESULT": `rooms.revealed_word`, `room_players.revealed_role`

### สิทธิ์

- client มีแค่ `SELECT` ตาม RLS — **ไม่มี insert/update/delete ตรงเลย**
- ทุกการเปลี่ยนแปลงผ่าน RPC (`security definer`) ซึ่งเช็กสิทธิ์ + เฟสเอง
- helper ภายในอยู่ใน schema `private` (ไม่ถูก expose ผ่าน API)

### RPC

| RPC | ใครเรียก | เฟส | ผล |
|---|---|---|---|
| `create_room(nickname)` | ใครก็ได้ | — | `{room_id, code}` |
| `join_room(code, nickname)` | ใครก็ได้ | LOBBY/RESULT (rejoin ได้ทุกเฟส) | `room_id` |
| `leave_room(room)` | ผู้เล่น (ไม่ใช่ host) | ทุกเฟส | กลางตา → ยกเลิกตา |
| `kick_player(room, uid)` | host | ทุกเฟส | กลางตา → ยกเลิกตา |
| `transfer_host(room, uid)` | host | ทุกเฟส | สำรองกรณีเครื่อง host มีปัญหา |
| `disband_room(room)` | host | ทุกเฟส | → CLOSED, ลบความลับทันที |
| `update_settings(room, patch)` | host | LOBBY/RESULT | validate แล้ว merge |
| `start_round(room)` | host | LOBBY/RESULT | เลือก Master → WORD_SELECT |
| `skip_master(room)` | host | WORD_SELECT | Master คนถัดไป |
| `submit_secret_word(room, word)` | Master | WORD_SELECT | สุ่ม Insider + แจกคำ → GUESSING |
| `start_guess_timer(room)` | Master | GUESSING (manual timer) | เริ่มจับเวลา |
| `mark_word_guessed(room, uid)` | Master | GUESSING | → VOTING |
| `set_seat_order(room, uids)` | host | LOBBY/WORD_SELECT/RESULT | เรียงลำดับคนถาม (โหมดนั่งต่อหน้ากัน) |
| `pass_question(room)` | คนที่ถึงตาถาม / Master (ข้าม) | GUESSING | ตาถามเลื่อนไปคนถัดไป (วนรอบ) |
| `accuse_insider(room, uid)` | ชาวบ้าน (ครั้งเดียวต่อตาทั้งวง) | GUESSING ที่เริ่มจับเวลา | ชี้ถูก → RESULT ทันที (INSIDER_CAUGHT), ชี้ผิด → ไม่มีโทษ — คืน true/false |
| `extend_time(room)` | Master | GUESSING ที่นาฬิกาเดินอยู่ | ต่อเวลา 30 × ครั้งที่ วิ (migration `20261212010000_extend_time_levels.sql`), ครบ 3 ครั้ง = `EXTEND_LIMIT` |
| `cast_vote(room, uid)` | ทุกคนยกเว้น Master | VOTING | โหวตครบ → RESULT อัตโนมัติ |
| `finish_round(room)` | ทุกคน | GUESSING/VOTING ที่หมดเวลา | → RESULT (GUESSING = `NOT_GUESSED`, VOTING = นับผลโหวต) — idempotent, ก่อนเวลา = `TOO_EARLY` |
| `cancel_round(room)` | host | WORD_SELECT/GUESSING/VOTING | → LOBBY ไม่เปิดเฉลย |
| `get_server_time()` | ทุกคน | — | ใช้คำนวณ clock offset |

### จุดที่ห้ามพัง (security invariants)

1. คำไม่เคยผ่านเครื่องใครนอกจาก Master (Master พิมพ์ → `submit_secret_word` ตรง)
2. ไม่มี RPC ไหนรับคำจาก host
3. `revealed_word` / `revealed_role` ถูกเขียนโดย `private.reveal_round` เท่านั้น (ตอนจบตา: โหวต หรือชี้ตัวถูก)
4. `finish_round` เปิดเฉลยได้เฉพาะเมื่อถึงเวลาจริง (กัน host กดจบเพื่อแอบดู)
5. `cancel_round` / `disband_room` ไม่เปิดเฉลย

ถ้าแก้ migration ให้รันชุดทดสอบใน §9 ซ้ำทุกครั้ง

---

## 5. Client

```
src/
├── types/game.ts            ชนิดข้อมูล + ค่าคงที่ (ต้องตรงกับ schema)
├── lib/
│   ├── supabase.ts          client + ensureAnonymousSession()
│   ├── rpc.ts               typed wrapper ของ RPC ทุกตัว (ทางเดียวที่ client เปลี่ยนข้อมูล)
│   ├── errors.ts            GameError + รหัส error จาก SQL
│   ├── serverClock.ts       syncServerClock() / serverNow()
│   ├── words.ts             คลังคำ + pickRandomWord()
│   └── i18n.tsx             I18nProvider / useI18n() / translate()
├── game/rules.ts            กติกาแบบ pure function (โหมดเครื่องเดียว, ตรงกับ SQL)
├── hooks/
│   ├── useAnonymousAuth.ts  ล็อกอินเงียบ (เฉพาะโหมดแยกเครื่อง)
│   ├── useMultiplayerRoom.ts state + Realtime + actions ของห้อง
│   ├── useLocalGame.ts      reducer โหมดเครื่องเดียว
│   └── useCountdown.ts      นับถอยหลัง + formatMs()
├── components/              RoleRevealCard, CountdownTimer, PlayerList, SettingsPanel, ErrorBanner
├── screens/
│   ├── HomeScreen.tsx
│   ├── multiplayer/         MultiplayerGame (สลับตามเฟส), Lobby, WordSelect, Guessing, Voting, Result
│   └── local/LocalGame.tsx
└── data/
    ├── words/{th,en}.json   คลังคำแยกหมวด (id หมวดต้องตรงกันทุกภาษา)
    └── locales/{th,en}.json ข้อความ UI (th = ต้นฉบับ)
```

### `useMultiplayerRoom`

| ข้อมูล | ได้มาจาก |
|---|---|
| `room` | Realtime UPDATE บน `rooms` |
| `players` | refetch เมื่อ `rooms` หรือ `room_players` เปลี่ยน |
| `secret` | ดึงเมื่อเข้า GUESSING / VOTING / RESULT |
| `votes` | ดึงเมื่อ RESULT |

- Realtime **DELETE event กรองด้วย filter ไม่ได้** แต่ทุกการลบผู้เล่นจะ update `rooms.master_queue` ด้วย → จับได้จาก UPDATE ของ `rooms`
- กลับมา `SUBSCRIBED` (เน็ตกลับมา) → refetch ทั้งหมด
- นาฬิกาใช้ `serverNow()` เสมอ หมดเวลาแล้วเครื่องไหนก็เรียก `finish_round` ได้ (ซ้ำได้)
- ห้องเป็น `CLOSED` หรือไม่พบตัวเองใน `players` (โดนเตะ) → กลับหน้าแรก

### การจำสถานะ

| key | ที่เก็บ | ใช้ทำอะไร |
|---|---|---|
| session ของ Supabase | localStorage (จัดการโดย supabase-js) | refresh แล้วยังเป็น user เดิม |
| `insider.roomId` | sessionStorage | refresh แล้วกลับเข้าห้องเดิม |
| `insider.nickname` | localStorage | จำชื่อเล่น |
| `?room=ABCD` | URL | ลิงก์เชิญ / QR เติมรหัสให้อัตโนมัติ |

### Error

SQL `raise exception 'NOT_HOST'` → `toGameError()` → `GameError.code` → ข้อความจาก `locales/*.json` คีย์ `error.<CODE>`
เพิ่มรหัสใหม่ต้องแก้ 3 ที่: SQL, `ERROR_CODES` ใน `errors.ts`, locales ทุกภาษา

---

## 6. โหมดเครื่องเดียว

```
SETUP → WORD_SELECT (ส่งเครื่องให้ Master พิมพ์/สุ่มคำ)
      → ROLE_REVEAL (ส่งต่อทีละคน ยกเว้น Master — แตะค้างดู แล้ว "ซ่อนและส่งต่อ")
      → GUESSING → VOTING → RESULT → ตาต่อไป
```

- ไม่เรียก Supabase เลย (อย่าเรียก `ensureAnonymousSession()` ในโหมดนี้)
- กติกาเรียกจาก `src/game/rules.ts` ชุดเดียวกับที่ต้องตรงกับ SQL
- การโหวตยังเป็น TODO: ส่งเครื่องทีละคน หรือชี้พร้อมกันแล้วให้ Master กรอกผล

---

## 7. คำศัพท์และภาษา

- เพิ่มหมวด: เพิ่ม `{ id, title, words[] }` ใน **ทุก** `words/*.json` ด้วย `id` เดียวกัน
- เพิ่มภาษา: สร้าง `words/<lang>.json` + `locales/<lang>.json`, เพิ่มใน `Language`, `BANKS`, `LOCALES` และเงื่อนไข `language in ('th','en')` ใน `update_settings` (SQL)
- คำอยู่ฝั่ง client เท่านั้น — Master สุ่มบนเครื่องตัวเอง ไม่มีใครเห็นตัวเลือก
- `npm run check:data` เช็ก id หมวดตรงกัน, คำซ้ำ, คำยาวเกิน, key ของ locale ครบ

---

## 8. Setup

1. สร้างโปรเจกต์ Supabase
2. **Authentication → Sign In / Providers → เปิด Anonymous Sign-Ins** (แนะนำเปิด CAPTCHA ด้วย)
3. SQL Editor → รัน `supabase/migrations/20261130000000_insider.sql`
   (หรือ `supabase db push` ถ้าใช้ Supabase CLI)
4. ถ้าต้องการล้างห้องอัตโนมัติ: เปิด extension `pg_cron` แล้วรันบล็อกท้ายไฟล์ migration
5. `cp .env.example .env` ใส่ URL + anon key
6. `npm install && npm run dev`

---

## 9. ทดสอบ

### ฐานข้อมูล (ทดสอบแล้วกับ Postgres 16 + stub ของ auth)

- [x] สร้างห้อง + เข้าห้อง 8 คน
- [x] เขียนตารางตรงไม่ได้ (`permission denied`)
- [x] คนที่ไม่ใช่ host เริ่มตาไม่ได้ (`NOT_HOST`)
- [x] host ส่งคำแทน Master ไม่ได้ (`NOT_MASTER`), จบตาก่อนเวลาไม่ได้ (`TOO_EARLY`)
- [x] แต่ละคนอ่าน `player_secrets` ได้แถวเดียว, ชาวบ้านได้ `secret_word = null`
- [x] 8 ตา → Master ครบ 8 คน, รอบใหม่ไม่ซ้ำคนล่าสุด
- [x] โหวตครบ → RESULT อัตโนมัติ, เฉลยถูก, เห็นโหวตทั้งหมดตอน RESULT
- [x] หมดเวลา → `NOT_GUESSED`, `finish_round` เรียกซ้ำได้
- [x] ออกกลางตา → ยกเลิกตาไม่เปิดเฉลย, host ออกไม่ได้, ยุบห้องแล้วความลับหมด

### ยังต้องทดสอบบน Supabase จริง

- [ ] Realtime: ทุกเครื่องเห็นการเปลี่ยนเฟส / คนเข้าออก / ยุบห้อง
- [ ] refresh กลางเกมแล้วกลับเข้าห้องเดิม (ทุกเฟส)
- [ ] clock offset: ปรับเวลาเครื่องผิด ๆ แล้วนาฬิกายังตรง
- [ ] เน็ตหลุดแล้วกลับมา

---

## 10. งานที่เหลือ (แนะนำตามลำดับ)

**กติกาแพ้ชนะ + บทลงโทษของวง (ตกลง 10–11 ธ.ค. 2026) — ✔ ทำแล้ว**

ข้อความจากวง (ตามต้นฉบับ):
1. ถ้าทายคำไม่ถูกเลย อินไซเดอร์กับโฮสต้องกินหมดแก้ว (ชาวบ้านชนะ)
2. ทายคำถูกแต่หาอินไซเดอร์ไม่ได้ ชาวบ้านกิน (ชาวบ้านแพ้)
3. ทายคำถูก ทายอินไซเดอร์ถูก อินไซเดอร์กินคนเดียว

กติกาที่แอปใช้:

| กรณี | ผล | ใครกิน |
|---|---|---|
| ทายคำไม่ถูก (หมดเวลา) | ชาวบ้านชนะ เฉลยทันที ไม่ต้องโหวต | Insider + Master หมดแก้ว |
| ทายคำถูก + หา Insider ไม่ได้ | Insider ชนะ | ชาวบ้าน |
| ทายคำถูก + หา Insider ได้ | ชาวบ้านชนะ | Insider คนเดียว |
| ชี้ตัวถูกก่อนทายคำได้ | ชาวบ้านชนะ จบตาทันที | Insider คนเดียว |
| กดปุ่ม "รู้ตัว Insider แล้ว" แต่ชี้ผิด | ทายคำต่อ (ป๊อปอัปทุกเครื่องบอกชื่อคนที่ต้องกิน) | คนชี้ 1 แก้ว ตอนนั้นเลย |
| ขอทดเวลา (แก้ 12 ธ.ค.) | บอก Master แล้วกิน จากนั้น Master กดให้ (กดได้คนเดียว): ครั้งที่ 1 +30 วิ, ครั้งที่ 2 +60 วิ, ครั้งที่ 3 +90 วิ | คนขอ: ครึ่งเป๊ก → 1 เป๊ก → 2 เป๊ก |

ข้อที่ถามวงแล้ว:
- [x] "โฮส" ในข้อ 1 = **Master** ของตานั้น (ยืนยันแล้ว 10 ธ.ค.)
- [x] ข้อ 1: หมดเวลาโดยทายคำไม่ถูก → **ไม่ต้องโหวต เฉลยทันที** ชาวบ้านชนะ, Insider + Master หมดแก้ว (ตกลง 10 ธ.ค.)
      แทนกติกา 2 ธ.ค. (หมดเวลาแล้วโหวตต่อ) — `settings.timeoutVotingSec` ยังอยู่ในฐานข้อมูลแต่ไม่ใช้แล้ว เอาตัวเลือกออกจากหน้าตั้งค่าแล้ว
      ⚠️ ต้องรัน `20261211000000_timeout_reveal.sql` ใน SQL Editor โหมดแยกเครื่องถึงจะใช้กติกานี้
- [x] ข้อ 2: **ชาวบ้านกินอย่างเดียว** Master ไม่ต้องกิน (ยืนยันแล้ว 10 ธ.ค.)

**Feedback จากเล่นจริงกับเพื่อน (1 ธ.ค. 2026)**
- [x] **ปุ่ม "ไม่ประสงค์ลงคะแนน" ตอนโหวต** — ต้องรัน `20261202010000_abstain_vote.sql` ใน SQL Editor
- [x] ~~หมดเวลาทายคำแล้วยังได้โหวตหา Insider~~ — ยกเลิก 10 ธ.ค. (ดูตารางด้านบน)
- [x] **ปุ่ม "รู้ตัว Insider แล้ว"** (โหมดแยกเครื่อง, migration `20261202020000_accuse_insider.sql`) — ตกลงแล้ว:
      ชี้ได้เฉพาะชาวบ้าน **ครั้งเดียวต่อตาทั้งวง** มีคนชี้แล้วปุ่มหายทุกเครื่อง (แก้ 11 ธ.ค., migration `20261212000000_one_accusation_per_round.sql`) / ชี้ผิดกิน 1 แก้วแล้วเล่นต่อ (ทุกคนเห็น) / **ชี้ถูก = ชาวบ้านชนะทันที** ไม่ต้องทายคำต่อ
      บทลงโทษตอนชี้ถูก: Insider กินคนเดียว (แก้ 11 ธ.ค.)
      ปุ่มแสดงให้ทุกคนที่ไม่ใช่ Master (Insider กดแล้วโดนปฏิเสธบนเครื่องตัวเอง) — หน้าจอไม่ฟ้องบทบาท
- [x] **รูปแบบการเล่น** (`settings.playStyle`, migration `20261208000000_play_style_seats.sql`):
      `REMOTE` (ค่าเริ่มต้น) เครื่องใครเครื่องมัน = สุ่มลำดับถาม + ปุ่ม "ถามแล้ว" / `IN_PERSON` นั่งต่อหน้ากัน = Host ลากเรียงลำดับ (`rooms.seat_order`, @dnd-kit) ไม่มีปุ่ม
- [x] **ป๊อปอัปประกาศ** (`components/Announcer.tsx`): ใครชี้ใคร + ผล (ชี้ผิดกิน 1 แก้ว), ทายคำถูก → "ยังหา Insider ไม่ได้ โหวตต่อ"
- [x] **หน้าทายคำ/โหวตอยู่ในจอเดียว**: นาฬิกาแนวนอน (`CountdownTimer compact`) + การ์ดบทบาทเตี้ย + ตาคนถามอยู่บน
- [x] **บอกตาคนถามคำถาม Master** (โหมดแยกเครื่อง, migration `20261203010000_question_turns.sql`):
      สุ่มลำดับทุกตาตอนเข้า GUESSING (ทุกคนยกเว้น Master, trigger บน `rooms`) → คนที่ถึงตากด "ถามแล้ว" ส่งต่อ, Master กด "ข้ามคนนี้" ได้
- [ ] (งานรอง — วงเน้นเครื่องใครเครื่องมัน) ปุ่ม "รู้ตัว Insider แล้ว" ใน **โหมดเครื่องเดียว** — ต้องออกแบบใหม่: จอเดียวกัน ถ้า Insider กดแล้วถูกปฏิเสธ = เปิดตัวเอง
- ~~บันทึกเดิมก่อนตกลงกติกา:~~
      ระหว่างทายคำ ถ้ามีคนจับได้ว่าใครเป็น Insider กดปุ่มชี้ตัวได้ทันที
      ถ้าเล่นจนจบแล้วยังไม่มีใครชี้ตัวได้ → เข้าสู่การโหวตหา Insider ตามเดิม
      ต้องแก้ 3 ที่: RPC ชี้ตัว + การตัดสินใน SQL (`resolve_round`), `rules.ts`, ปุ่ม/หน้าจอชี้ตัว (ทั้ง 2 โหมด)
      **ยังต้องตกลงกติกาก่อนทำ:**
      1. ใครกดได้: ✔ ตกลงแล้วว่า **Master ต้องไม่รู้ว่าใครเป็น Insider** (ระบบบังคับอยู่แล้ว) → Master อยู่ฝั่งชาวบ้าน
         จึงน่าจะกดชี้ได้เหมือนชาวบ้าน (รอยืนยัน) — Insider กดได้ไหม (ชี้คนอื่นเพื่อหลอก)?
         ⚠️ ห้ามให้ผลการชี้ (ถูก/ผิด) หรือ UI ใด ๆ หลุดว่าใครเป็น Insider ก่อนจบตา นอกจากกรณีชี้ถูก
      2. ชี้ถูก → จบตาทันที Master+ชาวบ้านชนะ? ถ้ายังทายคำไม่ได้ก็ยังนับว่าชนะไหม
      3. ชี้ผิด → อะไรเกิดขึ้น: Insider ชนะทันที / คนชี้หมดสิทธิ์ชี้-โหวต / ไม่มีโทษ เล่นต่อ
      4. ชี้ได้ช่วงไหน: เฉพาะระหว่างทายคำ / หลังทายถูกก่อนโหวตด้วย
      5. ต้องยืนยันก่อนชี้ไหม (กันกดพลาด) และทุกคนเห็นไหมว่าใครเป็นคนชี้
- [x] **รองรับ 10 คน**: `MAX_PLAYERS` + `join_room` (migration `20261203000000_ten_players.sql`) — Insider 2 คนยังเริ่มที่ 7 คน
      ต้องทำเป็น migration ใหม่แล้วรันบน Supabase อีกครั้ง — ทบทวน `TWO_INSIDERS_MIN_PLAYERS` (7) ด้วย
- [ ] **กำหนดคำเอง**: Master พิมพ์คำเองได้อยู่แล้ว (ปุ่มสุ่มเป็นตัวช่วย) — ถ้าหมายถึงให้วงตั้ง "ชุดคำของตัวเอง"
      ไว้สุ่ม ต้องเพิ่มหน้าจัดการคำ + เก็บไว้ในเครื่องหรือในห้อง (ยังต้องถามผู้เล่นว่าหมายถึงแบบไหน)

**M1 — เล่นได้จริงแบบแยกเครื่อง**
- [x] ตั้ง Supabase + รัน migration (สคริปต์จำลอง 4 ผู้เล่นผ่าน 22/22) + เล่นจริงกับเพื่อนบน Vercel
- [x] ยืนยันก่อนกด: ยุบห้อง, เตะ, ยกเลิกตา (มีคนทายถูก = ต้องเลือกคนทายถูกอีกขั้น)
- [x] ปุ่มแชร์ลิงก์เชิญ — [ ] QR code

**M2 — โหมดเครื่องเดียว**
- [x] UI โหวต (ส่งเครื่องทีละคน)
- [ ] กันกดย้อนกลับของเบราว์เซอร์ระหว่างเกม

**M3 — ขัดเกลา**
- [x] ดีไซน์จริง ("นาฬิกาทราย" + shadcn/ui)
- [ ] เสียง/สั่นเตือนเวลาใกล้หมด
- [ ] ขยายคลังคำ (หมวดละ 40–50 คำ) + หมวดใหม่
- [x] ปุ่มสลับภาษา
- [ ] PWA (ติดตั้งบนหน้าจอ, เล่นโหมดเครื่องเดียวออฟไลน์)

**ก่อนแชร์ลิงก์สาธารณะ**
- [ ] CAPTCHA (Turnstile) — แก้โค้ดก่อน แล้วค่อยเปิดใน Supabase
- [ ] `pg_cron` ล้างห้องเก่า

**ทางเลือกในอนาคต**
- [ ] คะแนนสะสมข้ามตา
- [ ] สร้าง TypeScript types จาก DB: `supabase gen types typescript`
