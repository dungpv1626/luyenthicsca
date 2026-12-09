import { adminDb } from "./supabase/admin";
import { DECKS, NEW_PER_DAY, SESSION_MAX, buildSession, previewIntervals } from "./flashcards";
import { dayVN, review, reviewedToday, type Card, type Rating } from "./srs";

export type StudyCard = { id: string; front: string; back: string; note: string | null; isNew: boolean; preview: Record<Rating, number> };
type State = { card_id: string; stability: number; difficulty: number; reps: number; lapses: number; last_review: string | null; due: string; created_at?: string };
const toCard = (s: State): Card => ({ stability: s.stability, difficulty: s.difficulty, reps: s.reps, lapses: s.lapses, lastReview: s.last_review, due: s.due });
/** Đọc hết dòng theo trang 1.000 (PostgREST trả tối đa 1.000 dòng mỗi lần); tối đa 20 trang. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- builder của Supabase khó gõ kiểu khi truyền qua hàm
async function all<T>(build: () => any): Promise<{ data: T[]; error: unknown }> {
  const out: T[] = [];
  for (let p = 0; p < 20; p++) {
    const { data, error } = await build().range(p * 1000, p * 1000 + 999);
    if (error) return { data: out, error };
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return { data: out, error: null };
}
const startOfDayVN = (now: Date) => new Date(`${dayVN(now)}T00:00:00+07:00`).toISOString();

/** Số thẻ mới học viên đã mở hôm nay (mọi bộ). */
async function newToday(userId: string, now: Date): Promise<number> {
  const { count } = await adminDb().from("flashcard_state").select("*", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", startOfDayVN(now));
  return count ?? 0;
}

export type DeckStat = { key: string; total: number; due: number; fresh: number; learned: number };

/** Thống kê từng bộ cho học viên. `ready` = false khi chưa chạy migration 0028. */
export async function deckStats(userId: string, now = new Date()): Promise<{ ready: boolean; decks: DeckStat[]; newLeft: number }> {
  const db = adminDb();
  const cards = await all<{ id: string; deck: string }>(() => db.from("flashcards").select("id, deck").eq("status", "approved").order("id"));
  if (cards.error) return { ready: false, decks: [], newLeft: 0 };
  const st = await all<{ card_id: string; due: string }>(() => db.from("flashcard_state").select("card_id, due").eq("user_id", userId).order("card_id"));
  const mine = new Map(st.data.map((s) => [s.card_id, s.due]));
  const nowIso = now.toISOString();
  const decks = DECKS.map((d) => {
    const ids = cards.data.filter((c) => c.deck === d.key).map((c) => c.id);
    const learned = ids.filter((id) => mine.has(id));
    return { key: d.key, total: ids.length, learned: learned.length, due: learned.filter((id) => mine.get(id)! <= nowIso).length, fresh: ids.length - learned.length };
  });
  return { ready: true, decks, newLeft: Math.max(0, NEW_PER_DAY - (await newToday(userId, now))) };
}

/** Buổi học một bộ: thẻ đến hạn + thẻ mới trong hạn mức ngày, kèm khoảng ôn xem trước của 4 nút. */
export async function studySession(userId: string, deck: string, now = new Date()): Promise<StudyCard[]> {
  const db = adminDb();
  const { data: cards } = await all<{ id: string; front: string; back: string; note: string | null }>(() => db.from("flashcards").select("id, front, back, note, position").eq("deck", deck).eq("status", "approved").order("position").order("created_at").order("id"));
  if (!cards.length) return [];
  const { data: st } = await all<State>(() => db.from("flashcard_state").select("card_id, stability, difficulty, reps, lapses, last_review, due").eq("user_id", userId).order("card_id")); // lọc theo học viên (danh sách id thẻ quá dài để đưa vào URL)
  const state = new Map(st.map((s) => [s.card_id, s]));
  const nowIso = now.toISOString();
  const due = cards.filter((c) => state.get(c.id) && state.get(c.id)!.due <= nowIso).sort((a, b) => state.get(a.id)!.due.localeCompare(state.get(b.id)!.due));
  const fresh = cards.filter((c) => !state.has(c.id));
  const left = Math.max(0, NEW_PER_DAY - (await newToday(userId, now)));
  return buildSession(due, fresh, left, SESSION_MAX).map((c) => {
    const s = state.get(c.id);
    return { id: c.id, front: c.front, back: c.back, note: c.note, isNew: !s, preview: previewIntervals(s ? toCard(s) : null, now) };
  });
}

/**
 * Ghi một lần tự chấm. Thẻ đã chấm hôm nay (vd bấm Quên rồi gặp lại cuối buổi) thì không đổi lịch nữa.
 * Trả về số ngày tới lần ôn kế tiếp.
 */
export async function rateCard(userId: string, cardId: string, g: Rating, now = new Date()): Promise<{ ok: boolean; days?: number }> {
  const db = adminDb();
  const { data: card } = await db.from("flashcards").select("id").eq("id", cardId).eq("status", "approved").maybeSingle();
  if (!card) return { ok: false };
  const { data: s } = await db.from("flashcard_state").select("card_id, stability, difficulty, reps, lapses, last_review, due").eq("user_id", userId).eq("card_id", cardId).maybeSingle();
  const prev = s ? toCard(s as State) : null;
  if (reviewedToday(prev, now)) return { ok: true };
  const c = review(prev, g, now);
  const up = await db.from("flashcard_state").upsert({ user_id: userId, card_id: cardId, stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, last_rating: g, last_review: c.lastReview, due: c.due }, { onConflict: "user_id,card_id" });
  if (up.error) { console.error("ghi thẻ ghi nhớ lỗi:", up.error); return { ok: false }; }
  await db.from("flashcard_logs").insert({ user_id: userId, card_id: cardId, rating: g, elapsed_days: prev?.lastReview ? Math.round(((now.getTime() - Date.parse(prev.lastReview)) / 86_400_000) * 100) / 100 : null, stability: c.stability, difficulty: c.difficulty, reviewed_at: c.lastReview });
  return { ok: true, days: Math.round((Date.parse(c.due) - now.getTime()) / 86_400_000) };
}

/** Số thẻ ghi nhớ đến hạn (cho Tổng quan); lỗi thì 0. */
export async function flashDueCount(userId: string, now = new Date()): Promise<number> {
  const { count, error } = await adminDb().from("flashcard_state").select("*", { count: "exact", head: true }).eq("user_id", userId).lte("due", now.toISOString());
  return error ? 0 : count ?? 0;
}
