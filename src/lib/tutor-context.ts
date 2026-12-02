import { adminDb } from "./supabase/admin";
import { getAccess } from "./entitlement";
import { planDef } from "./plans";
import { getSkillProfile } from "./skills";
import { todayVN } from "./plan";
import { isTutorMode, profileBlock, type TutorMode } from "./tutor-persona";

/**
 * Hồ sơ học viên cho Ngưu AI (tên, mục tiêu, ngày thi, Readiness, chủ đề yếu, lộ trình hôm nay).
 * Nhớ 5 phút trong bộ nhớ Worker để mỗi câu hỏi không phải đọc lại toàn bộ lịch sử bài làm (giới hạn CPU, lỗi 1102).
 */
const CACHE = new Map<string, { at: number; text: string }>();
const TTL = 5 * 60 * 1000;

export async function tutorProfileText(userId: string): Promise<string> {
  const hit = CACHE.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.text;
  const db = adminDb();
  const today = todayVN();
  const [{ data: prof }, access, sk, { data: plan }] = await Promise.all([
    db.from("profiles").select("full_name, target, exam_date").eq("id", userId).maybeSingle(),
    getAccess(userId),
    getSkillProfile(userId).catch(() => null),
    db.from("study_plans").select("id, goal, target_readiness").eq("user_id", userId).eq("active", true).maybeSingle(),
  ]);
  let planInfo = null;
  if (plan) {
    const { data: tasks } = await db.from("plan_tasks").select("title, due_date, done_at").eq("plan_id", plan.id).limit(2000);
    const all = tasks ?? [];
    planInfo = {
      goal: plan.goal, targetReadiness: plan.target_readiness,
      todayTasks: all.filter((t) => t.due_date === today && !t.done_at).map((t) => t.title as string),
      overdue: all.filter((t) => t.due_date < today && !t.done_at).length,
      doneTasks: all.filter((t) => t.done_at).length, totalTasks: all.length,
    };
  }
  const text = profileBlock({
    fullName: prof?.full_name ?? "", target: prof?.target, examDate: prof?.exam_date, today,
    planName: planDef(access.plan).name, readiness: sk?.latestReadiness ?? null,
    weak: sk?.weak.map((t) => ({ topic: t.topic, pct: t.pct })), strong: sk?.strong.map((t) => ({ topic: t.topic, pct: t.pct })),
    plan: planInfo,
  });
  if (CACHE.size > 500) CACHE.clear();
  CACHE.set(userId, { at: Date.now(), text });
  return text;
}

/** Chế độ đang lưu và thời điểm đồng ý. Chưa chạy migration 0025 thì coi như "nghiêm túc", chưa đồng ý. */
export async function tutorModeOf(userId: string): Promise<{ mode: TutorMode; consentAt: string | null; ready: boolean }> {
  const { data, error } = await adminDb().from("profiles").select("tutor_mode, roast_consent_at").eq("id", userId).maybeSingle();
  if (error) return { mode: "serious", consentAt: null, ready: false };
  const consentAt = (data?.roast_consent_at as string | null) ?? null;
  const mode = isTutorMode(data?.tutor_mode) && (data.tutor_mode !== "roast" || consentAt) ? data.tutor_mode : "serious";
  return { mode, consentAt, ready: true };
}
