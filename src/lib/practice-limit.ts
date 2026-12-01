/**
 * Giới hạn luyện tập theo gói (logic thuần, có test ở practice-limit.test.ts):
 * - Premium / VIP: không giới hạn.
 * - Basic: không giới hạn ở các môn đã chọn; môn khác như gói Miễn phí.
 * - Miễn phí: tối đa FREE_PRACTICE_PER_DAY câu mỗi ngày, chỉ câu Dễ.
 * Luyện lại câu đã sai và nhiệm vụ lộ trình không tính vào hạn mức ngày (lộ trình vẫn chỉ lấy câu Dễ ở môn chưa mở).
 */
import { isPlanSubject, type Access } from "./plans.ts";

export const FREE_PRACTICE_PER_DAY = 20;
export const FREE_DIFFICULTIES: readonly Diff[] = ["easy"];
export type Diff = "easy" | "medium" | "hard";

/** Môn này (hoặc mọi môn khi không chọn môn) có được luyện không giới hạn không. */
export function practiceUnlimited(a: Access, subject?: string | null): boolean {
  if (a.fullUntil) return true;
  return isPlanSubject(subject) && !!a.subjects[subject];
}

/** Số câu luyện hôm nay tính vào hạn mức: câu thuộc môn chưa mở (gói Premium/VIP luôn 0). */
export function countLimited(a: Access, subjectsOfToday: (string | null | undefined)[]): number {
  if (a.fullUntil) return 0;
  return subjectsOfToday.filter((s) => !practiceUnlimited(a, s)).length;
}

export type PracticeGrant =
  | { ok: true; count: number; difficulties?: Diff[]; limited: boolean }
  | { ok: false; reason: "hard" | "quota" };

/** Áp hạn mức cho một yêu cầu luyện tập: chặn độ khó ngoài FREE_DIFFICULTIES, cắt số câu theo phần còn lại trong ngày. */
export function grantPractice(p: { unlimited: boolean; usedToday: number; count: number; difficulty?: Diff | null }): PracticeGrant {
  if (p.unlimited) return { ok: true, count: p.count, difficulties: p.difficulty ? [p.difficulty] : undefined, limited: false };
  if (p.difficulty && !FREE_DIFFICULTIES.includes(p.difficulty)) return { ok: false, reason: "hard" };
  const left = FREE_PRACTICE_PER_DAY - p.usedToday;
  if (left <= 0) return { ok: false, reason: "quota" };
  return { ok: true, count: Math.min(p.count, left), difficulties: p.difficulty ? [p.difficulty] : [...FREE_DIFFICULTIES], limited: true };
}
