#!/usr/bin/env node
// Dựng lịch ôn tập ngắt quãng (review_cards, review_logs; migration 0027) từ lịch sử làm bài cũ, để học viên cũ có ngay
// câu đến hạn. Phát lại từng bài đã nộp theo thời gian, dùng đúng thuật toán của web (src/lib/srs.ts): mỗi câu đã trả lời
// là một lượt ôn, mỗi câu chỉ một lượt mỗi ngày. Chỉ dựng cho học viên CHƯA có thẻ nào (chạy lại không ghi đè, không trùng).
//   node --env-file=.env.local scripts/backfill-srs.mjs --dry   # chỉ in số liệu
//   node --env-file=.env.local scripts/backfill-srs.mjs         # ghi vào DB
import { createClient } from "@supabase/supabase-js";
import { rateAnswer, review, reviewedToday } from "../src/lib/srs.ts";

const DRY = process.argv.includes("--dry");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function fetchAll(build) { const out = []; for (let from = 0; ; from += 1000) { const { data, error } = await build().range(from, from + 999); if (error) throw new Error(error.message); out.push(...data); if (data.length < 1000) break; } return out; }

const atts = await fetchAll(() => sb.from("attempts").select("id, user_id, answers, time_spent, submitted_at").not("submitted_at", "is", null).order("submitted_at"));
const has = new Set((await fetchAll(() => sb.from("review_cards").select("user_id"))).map((r) => r.user_id));
const qids = [...new Set(atts.flatMap((a) => Object.keys(a.answers ?? {})))];
const qinfo = new Map();
for (let i = 0; i < qids.length; i += 200) {
  const { data, error } = await sb.from("questions").select("id, correct_answer, est_time_sec").in("id", qids.slice(i, i + 200));
  if (error) throw new Error(error.message);
  for (const q of data) qinfo.set(q.id, q);
}

const byUser = new Map();
for (const a of atts) if (!has.has(a.user_id)) (byUser.get(a.user_id) ?? byUser.set(a.user_id, []).get(a.user_id)).push(a);
console.log(`${atts.length} bài đã nộp · ${has.size} học viên đã có lịch ôn (bỏ qua) · dựng cho ${byUser.size} học viên`);

const now = new Date();
let nCards = 0, nLogs = 0, nDue = 0;
for (const [user, list] of byUser) {
  const cards = new Map(), logs = [];
  for (const a of list) {
    const at = new Date(a.submitted_at);
    for (const [qid, ans] of Object.entries(a.answers ?? {})) {
      const q = qinfo.get(qid);
      if (!q) continue; // câu đã bị xóa
      const prev = cards.get(qid)?.card ?? null;
      if (reviewedToday(prev, at)) continue;
      const g = rateAnswer(ans === q.correct_answer, Number(a.time_spent?.[qid]) || null, q.est_time_sec);
      const c = review(prev, g, at);
      cards.set(qid, { card: c, g });
      logs.push({ user_id: user, question_id: qid, attempt_id: a.id, rating: g, elapsed_days: prev?.lastReview ? Math.round(((at - Date.parse(prev.lastReview)) / 86_400_000) * 100) / 100 : null, stability: c.stability, difficulty: c.difficulty, reviewed_at: c.lastReview });
    }
  }
  const rows = [...cards].map(([qid, { card: c, g }]) => ({ user_id: user, question_id: qid, stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, last_rating: g, last_review: c.lastReview, due: c.due }));
  const due = rows.filter((r) => Date.parse(r.due) <= now.getTime()).length;
  nCards += rows.length; nLogs += logs.length; nDue += due;
  console.log(`  ${user.slice(0, 8)}…  ${list.length} bài · ${rows.length} thẻ · ${due} câu đến hạn ngay`);
  if (DRY) continue;
  for (let i = 0; i < rows.length; i += 500) { const { error } = await sb.from("review_cards").upsert(rows.slice(i, i + 500), { onConflict: "user_id,question_id" }); if (error) throw new Error(error.message); }
  for (let i = 0; i < logs.length; i += 500) { const { error } = await sb.from("review_logs").insert(logs.slice(i, i + 500)); if (error) throw new Error(error.message); }
}
console.log(`${DRY ? "[thử] sẽ ghi" : "Đã ghi"} ${nCards} thẻ, ${nLogs} lượt ôn; ${nDue} câu đến hạn ngay.`);
