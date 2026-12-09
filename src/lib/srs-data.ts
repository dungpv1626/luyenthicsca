import { adminDb } from "./supabase/admin";
import { dayVN, forecast, rateAnswer, review, reviewedToday, streak, type Card } from "./srs";

/** Số câu tối đa mỗi buổi ôn. */
export const REVIEW_BATCH = 20;
export const REVIEW_TITLE = "Ôn tập ngắt quãng";

type Row = { question_id: string; stability: number; difficulty: number; reps: number; lapses: number; last_review: string | null; due: string };
const toCard = (r: Row): Card => ({ stability: r.stability, difficulty: r.difficulty, reps: r.reps, lapses: r.lapses, lastReview: r.last_review, due: r.due });

/**
 * Ghi nhận các câu vừa làm vào lịch ôn (gọi sau khi nộp bài, mọi loại bài). Mỗi câu đã trả lời là một lượt ôn,
 * mức nhớ suy ra từ đúng/sai và thời gian (rateAnswer); câu đã ôn trong hôm nay thì bỏ qua.
 * Không bao giờ làm hỏng việc nộp bài: lỗi (vd chưa chạy migration 0027) chỉ ghi nhật ký.
 */
export async function recordReviews(userId: string, attemptId: string, items: { id: string; correct: boolean; spent?: number | null; est?: number | null }[], now = new Date()) {
  if (!items.length) return;
  try {
    const db = adminDb();
    const { data, error } = await db.from("review_cards").select("question_id, stability, difficulty, reps, lapses, last_review, due").eq("user_id", userId).in("question_id", items.map((i) => i.id));
    if (error) throw error;
    const old = new Map((data as Row[] | null ?? []).map((r) => [r.question_id, toCard(r)]));
    const cards: Record<string, unknown>[] = [], logs: Record<string, unknown>[] = [];
    for (const it of items) {
      const prev = old.get(it.id) ?? null;
      if (reviewedToday(prev, now)) continue;
      const g = rateAnswer(it.correct, it.spent, it.est);
      const c = review(prev, g, now);
      cards.push({ user_id: userId, question_id: it.id, stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, last_rating: g, last_review: c.lastReview, due: c.due });
      logs.push({ user_id: userId, question_id: it.id, attempt_id: attemptId, rating: g, elapsed_days: prev?.lastReview ? Math.round(((now.getTime() - Date.parse(prev.lastReview)) / 86_400_000) * 100) / 100 : null, stability: c.stability, difficulty: c.difficulty, reviewed_at: c.lastReview });
    }
    if (!cards.length) return;
    const up = await db.from("review_cards").upsert(cards, { onConflict: "user_id,question_id" });
    if (up.error) throw up.error;
    const lg = await db.from("review_logs").insert(logs);
    if (lg.error) throw lg.error;
  } catch (e) {
    console.error("ghi lịch ôn tập lỗi (đã chạy migration 0027 chưa?):", e);
  }
}

/** Các câu đến hạn ôn (quá hạn trước), chỉ câu còn được duyệt. */
export async function dueQuestionIds(userId: string, limit = REVIEW_BATCH, now = new Date()): Promise<string[]> {
  const db = adminDb();
  const { data } = await db.from("review_cards").select("question_id").eq("user_id", userId).lte("due", now.toISOString()).order("due").limit(limit * 2);
  const ids = (data ?? []).map((r) => r.question_id as string);
  if (!ids.length) return [];
  const { data: ok } = await db.from("questions").select("id").in("id", ids).eq("status", "approved");
  const set = new Set((ok ?? []).map((q) => q.id));
  return ids.filter((id) => set.has(id)).slice(0, limit);
}

export type ReviewSummary = { ready: boolean; due: number; total: number; streak: number; week: number[]; nextDue: string | null; reviewedToday: number };

/** Tóm tắt cho trang Ôn tập và thẻ ở Tổng quan. `ready` = false khi chưa có bảng (migration 0027 chưa chạy). */
export async function reviewSummary(userId: string, now = new Date()): Promise<ReviewSummary> {
  const db = adminDb();
  const in7 = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  const [due, total, soon, next, logs] = await Promise.all([
    db.from("review_cards").select("*", { count: "exact", head: true }).eq("user_id", userId).lte("due", now.toISOString()),
    db.from("review_cards").select("*", { count: "exact", head: true }).eq("user_id", userId),
    db.from("review_cards").select("due").eq("user_id", userId).lte("due", in7).limit(1000),
    db.from("review_cards").select("due").eq("user_id", userId).gt("due", now.toISOString()).order("due").limit(1),
    db.from("review_logs").select("reviewed_at").eq("user_id", userId).gte("reviewed_at", new Date(now.getTime() - 120 * 86_400_000).toISOString()).order("reviewed_at", { ascending: false }).limit(3000),
  ]);
  if (due.error || total.error) return { ready: false, due: 0, total: 0, streak: 0, week: Array(7).fill(0), nextDue: null, reviewedToday: 0 };
  const days = (logs.data ?? []).map((l) => dayVN(l.reviewed_at));
  const today = dayVN(now);
  return {
    ready: true, due: due.count ?? 0, total: total.count ?? 0,
    streak: streak(days, now), week: forecast((soon.data ?? []).map((r) => r.due), now, 7),
    nextDue: next.data?.[0]?.due ?? null, reviewedToday: days.filter((d) => d === today).length,
  };
}

/** Chỉ số câu đến hạn (nhẹ, cho Tổng quan và Ngưu AI); lỗi (chưa có bảng) thì 0. */
export async function dueCount(userId: string, now = new Date()): Promise<number> {
  const { count, error } = await adminDb().from("review_cards").select("*", { count: "exact", head: true }).eq("user_id", userId).lte("due", now.toISOString());
  return error ? 0 : count ?? 0;
}
