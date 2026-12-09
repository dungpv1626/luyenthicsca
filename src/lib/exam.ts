import { adminDb } from "./supabase/admin";
import { getAccess } from "./entitlement";
import { canOpenPaidTest } from "./plans";
import { generateReport } from "./ai";
import { scoreAttempt, type ScoredQuestion } from "./scoring";
import { QUICK_TEST, SUBJECT_KEYS, type Difficulty, type Subject } from "./constants";
import { countLimited } from "./practice-limit";
import type { Access } from "./plans";
import { classify, topicByKey, zhTrackOf, type ZhTrack } from "./syllabus";
import { mixFor, pickPractice, poolAccuracy, type Cand } from "./practice-pick";
import { recordReviews, REVIEW_TITLE } from "./srs-data";

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

const PAGE = 1000, MAX_PAGES = 12;

/**
 * Đọc hết câu hỏi khớp bộ lọc theo trang 1.000 dòng (Supabase trả tối đa 1.000 dòng mỗi lần; trước đây chỉ lấy được
 * 1.000 câu đầu, không ngẫu nhiên, nên chuyên đề lớn chỉ được chọn trong một phần ngân hàng).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- builder của Supabase khó gõ kiểu khi truyền qua hàm
async function fetchPool<T>(filter: (q: any) => any, cols: string): Promise<T[]> {
  const db = adminDb();
  const { count, error } = await filter(db.from("questions").select("id", { count: "exact", head: true }));
  if (error) throw error;
  const pages = Math.min(MAX_PAGES, Math.ceil((count ?? 0) / PAGE));
  const parts = await Promise.all(Array.from({ length: pages }, (_, i) => filter(db.from("questions").select(cols)).order("id").range(i * PAGE, i * PAGE + PAGE - 1)));
  return parts.flatMap((r: { data: T[] | null; error: unknown }) => { if (r.error) throw r.error; return r.data ?? []; });
}

/**
 * Lịch sử làm bài 90 ngày gần nhất (kết quả mới nhất của mỗi câu): answered/wrong để tính độ chính xác trên chuyên đề,
 * seen = câu làm đúng trong 14 ngày gần đây (ưu tiên tránh lặp).
 */
async function practiceHistory(userId: string) {
  const now = Date.now();
  const { data } = await adminDb().from("attempts").select("answers, wrong_ids, submitted_at").eq("user_id", userId)
    .gte("submitted_at", new Date(now - 90 * 86400000).toISOString()).order("submitted_at", { ascending: false }).limit(100);
  const answered = new Set<string>(), wrong = new Set<string>(), seen = new Set<string>();
  for (const a of data ?? []) {
    const bad = new Set((a.wrong_ids ?? []) as string[]);
    const recent = Date.parse(a.submitted_at) >= now - 14 * 86400000;
    for (const id of Object.keys((a.answers ?? {}) as Record<string, string>)) {
      if (answered.has(id)) continue; // đã có kết quả mới hơn
      answered.add(id);
      if (bad.has(id)) wrong.add(id); else if (recent) seen.add(id);
    }
  }
  return { answered, wrong, seen };
}

/**
 * Chọn câu hỏi đã duyệt. Nhiều môn thì chia đều theo môn.
 * `userId` (chỉ buổi luyện tập): ưu tiên câu chưa làm đúng gần đây và, khi không chọn độ khó, chia độ khó theo
 * độ chính xác của học viên trên chính bể câu này (xem practice-pick.ts). Quick Test, đề ghép thì không truyền.
 */
export async function pickQuestions(opts: { subjects?: Subject[]; topic?: string; module?: string; topicKey?: string; track?: ZhTrack; difficulty?: Difficulty; difficulties?: Difficulty[]; count: number; userId?: string }) {
  const subjects = opts.subjects?.length ? opts.subjects : SUBJECT_KEYS;
  type Row = Cand & { topic?: string | null; subtopic?: string | null };
  const top = opts.topicKey && opts.subjects?.length === 1 ? topicByKey(opts.subjects[0], opts.topicKey) : null;
  if (opts.topicKey && !top) return [];
  // chuyên đề theo đề cương: lọc theo mô-đun trong DB rồi phân loại từng câu (chuyên đề được tính, không lưu)
  const mod = top ? top.module : opts.module;
  const filter = (q: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    q = q.eq("status", "approved").in("subject", subjects);
    if (opts.topic) q = q.eq("topic", opts.topic);
    if (mod) q = q.eq("module", mod);
    if (opts.difficulty) q = q.eq("difficulty", opts.difficulty);
    else if (opts.difficulties?.length) q = q.in("difficulty", opts.difficulties);
    return q;
  };
  let pool = await fetchPool<Row>(filter, top ? "id, subject, difficulty, topic, subtopic" : "id, subject, difficulty");
  if (top) {
    const memo = new Map<string, boolean>(); // phân loại theo (chủ đề, chủ đề con) một lần, tránh tốn CPU Worker
    pool = pool.filter((r) => {
      const k = `${r.topic}|${r.subtopic ?? ""}`;
      if (!memo.has(k)) memo.set(k, classify({ ...r, topic: r.topic ?? "", subtopic: r.subtopic ?? null }).topic === opts.topicKey && (!opts.track || zhTrackOf(r.subtopic) === opts.track));
      return memo.get(k)!;
    });
  }
  if (!opts.userId) return pickPractice(pool, { count: opts.count });
  const h = await practiceHistory(opts.userId);
  const mix = opts.difficulty ? null : mixFor(poolAccuracy(pool.map((r) => r.id), h.answered, h.wrong));
  return pickPractice(pool, { count: opts.count, seen: h.seen, mix });
}

/**
 * Số câu luyện tập hôm nay (giờ Việt Nam) tính vào hạn mức gói Miễn phí: buổi luyện tự chọn, không tính luyện lại câu sai, ôn tập ngắt quãng
 * và nhiệm vụ lộ trình; với Basic chỉ đếm câu thuộc môn chưa mở (xem practice-limit.ts).
 */
export async function practiceUsedToday(userId: string, access: Access): Promise<number> {
  if (access.fullUntil) return 0;
  const db = adminDb();
  const since = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date())}T00:00:00+07:00`).toISOString();
  const { data } = await db.from("attempts").select("question_ids, title").eq("user_id", userId).eq("kind", "practice")
    .is("plan_task_id", null).neq("title", WRONG_PRACTICE_TITLE).neq("title", REVIEW_TITLE).gte("started_at", since).limit(200);
  const ids = (data ?? []).flatMap((a) => (a.question_ids ?? []) as string[]);
  if (!ids.length) return 0;
  if (!Object.keys(access.subjects).length) return ids.length; // gói Miễn phí: mọi câu đều tính
  const subj = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: qs } = await db.from("questions").select("id, subject").in("id", ids.slice(i, i + 200));
    for (const q of qs ?? []) subj.set(q.id, q.subject);
  }
  return countLimited(access, ids.map((id) => subj.get(id)));
}

export const WRONG_PRACTICE_TITLE = "Luyện lại câu đã sai";

export async function createAttempt(p: {
  userId: string;
  kind: "quick" | "mock" | "practice";
  title: string;
  questionIds: string[];
  durationSec: number;
  testId?: string;
  planTaskId?: string;
}) {
  const { data, error } = await adminDb()
    .from("attempts")
    .insert({
      user_id: p.userId,
      test_id: p.testId ?? null,
      kind: p.kind,
      title: p.title,
      question_ids: p.questionIds,
      duration_sec: p.durationSec,
      plan_task_id: p.planTaskId ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/** Đề miễn phí; hoặc gói còn hạn mở được đề này (Basic theo môn đã chọn / Premium, VIP mở tất cả, xem canOpenPaidTest); hoặc đã mua lẻ trước đây → được làm bài. */
export async function canAccessTest(userId: string, test: { id: string; price_vnd: number; scope?: string | null; subject?: string | null; level?: number | null; sim?: boolean | null }) {
  if (test.price_vnd === 0) return true;
  let t = test;
  if (t.scope === undefined || t.level === undefined || t.sim === undefined) t = { ...t, ...((await adminDb().from("tests").select("scope, subject, level, sim").eq("id", test.id).single()).data ?? {}) };
  if (canOpenPaidTest(await getAccess(userId), t)) return true;
  const { data } = await adminDb().from("orders").select("id").eq("user_id", userId).eq("test_id", test.id).eq("status", "paid").limit(1);
  return !!data?.length;
}

export async function startQuickTest(userId: string) {
  const ids = await pickQuestions({ count: QUICK_TEST.questions });
  if (!ids.length) throw new Error("Ngân hàng câu hỏi chưa có câu đã duyệt.");
  return createAttempt({ userId, kind: "quick", title: "Quick Test CSCA", questionIds: ids, durationSec: QUICK_TEST.minutes * 60 });
}

/** Chấm điểm + gọi AI. Idempotent: nộp lại không đổi kết quả. */
export async function submitAttempt(attemptId: string, userId: string, answers: Record<string, string>, timeSpent: Record<string, number>) {
  const db = adminDb();
  const { data: att } = await db.from("attempts").select("*").eq("id", attemptId).eq("user_id", userId).single();
  if (!att) throw new Error("Không tìm thấy bài thi");
  if (att.submitted_at) return;

  // Quá hạn quá 60s thì không chấp nhận đáp án mới (chống gian lận thời gian)
  const elapsed = (Date.now() - new Date(att.started_at).getTime()) / 1000;
  const late = elapsed > att.duration_sec + 60;

  const { data: qs } = await db
    .from("questions")
    .select("id, subject, topic, difficulty, correct_answer, est_time_sec")
    .in("id", att.question_ids);
  const byId = new Map((qs ?? []).map((q) => [q.id, q as ScoredQuestion]));
  const ordered = (att.question_ids as string[]).map((id) => byId.get(id)).filter(Boolean) as ScoredQuestion[];

  const clean: Record<string, string> = {};
  if (!late) for (const q of ordered) if (["A", "B", "C", "D"].includes(answers[q.id])) clean[q.id] = answers[q.id];
  const { correct, readiness, breakdown } = scoreAttempt(ordered, clean, timeSpent);

  // Làm dưới 20% số câu: không đủ dữ liệu để chấm Readiness hay phân tích (không gọi AI)
  const answered = Object.keys(clean).length;
  const insufficient = ordered.length > 0 && answered < Math.ceil(ordered.length * 0.2);
  const wrong_ids = ordered.filter((q) => (insufficient ? clean[q.id] !== undefined : true) && clean[q.id] !== q.correct_answer).map((q) => q.id);
  const { data: prof } = insufficient ? { data: null } : await db.from("profiles").select("target").eq("id", userId).single();
  const ai_report = insufficient
    ? { source: "rule" as const, summary: `Bạn mới trả lời ${answered}/${ordered.length} câu nên chưa đủ dữ liệu để đánh giá. Bài này không được tính vào Readiness và tiến bộ của bạn.`, strengths: [], weaknesses: [], next_steps: ["Làm lại bài và cố gắng trả lời hết các câu (câu chưa chắc có thể đánh dấu để xem lại).", "Nếu bạn chưa quen dạng đề, hãy luyện tập theo chủ đề trước khi thi thử."] }
    : await generateReport(breakdown, readiness, { goal: prof?.target });

  await db
    .from("attempts")
    .update({ answers: clean, time_spent: timeSpent, submitted_at: new Date().toISOString(), score: correct, readiness, breakdown: insufficient ? { ...breakdown, insufficient: true } : breakdown, ai_report, wrong_ids })
    .eq("id", attemptId)
    .is("submitted_at", null);
  // Lịch ôn tập ngắt quãng: mỗi câu đã trả lời là một lượt ôn (mức nhớ theo đúng/sai và thời gian, xem srs.ts)
  await recordReviews(userId, attemptId, ordered.filter((q) => clean[q.id] !== undefined).map((q) => ({ id: q.id, correct: clean[q.id] === q.correct_answer, spent: Number(timeSpent?.[q.id]) || null, est: (q as ScoredQuestion & { est_time_sec?: number }).est_time_sec ?? null })));
  // Hoàn thành nhiệm vụ trong lộ trình nếu bài làm bắt đầu từ nhiệm vụ đó
  if (att.plan_task_id) await db.from("plan_tasks").update({ done_at: new Date().toISOString() }).eq("id", att.plan_task_id).eq("user_id", userId).is("done_at", null);
}

/** Các câu người dùng từng làm sai (mới nhất trước), chỉ lấy câu còn ở trạng thái approved. */
export async function wrongQuestionIds(userId: string, limit = 200) {
  const db = adminDb();
  const { data } = await db.from("attempts").select("wrong_ids").eq("user_id", userId).not("submitted_at", "is", null).order("submitted_at", { ascending: false }).limit(30);
  const ids = [...new Set((data ?? []).flatMap((a) => a.wrong_ids as string[]))];
  if (!ids.length) return [];
  const { data: ok } = await db.from("questions").select("id").in("id", ids).eq("status", "approved");
  const set = new Set((ok ?? []).map((q) => q.id));
  return ids.filter((id) => set.has(id)).slice(0, limit);
}

export { shuffle };
