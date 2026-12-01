// Góp ý sửa khuôn: trạng thái, chuyển trạng thái hợp lệ, nhật ký và kiểm tra đề xuất của AI.
// Thuần logic (không phụ thuộc DB) để kiểm thử được. Xem migration 0019_template_feedback.sql.

export type FeedbackStatus = "pending" | "drafting" | "proposed" | "needs_human" | "approved" | "applied" | "cancelled" | "reverting" | "reverted";
export type FeedbackAction = "revise" | "approve" | "cancel" | "start_draft" | "propose" | "give_up" | "applied" | "add_note" | "undo" | "reverted" | "undo_failed";

export const FEEDBACK_STATUS: Record<FeedbackStatus, { label: string; tone: "warn" | "info" | "ok" | "bad" | "muted"; hint: string }> = {
  pending: { label: "Chờ AI sửa", tone: "warn", hint: "AI sẽ đọc góp ý và soạn bản sửa khuôn." },
  drafting: { label: "AI đang sửa", tone: "info", hint: "AI đang sửa và chạy kiểm tra, thường mất vài phút." },
  proposed: { label: "Chờ giáo viên xem", tone: "info", hint: "Xem câu mẫu trước và sau khi sửa, rồi bấm Áp dụng hoặc Chưa ổn." },
  needs_human: { label: "Cần người sửa", tone: "bad", hint: "AI không tự sửa được; quản trị sẽ xử lý." },
  approved: { label: "Đã đồng ý, chờ áp dụng", tone: "ok", hint: "Đang đưa bản sửa lên website và tạo lại biến thể." },
  applied: { label: "Đã áp dụng", tone: "ok", hint: "Khuôn và biến thể đã được cập nhật." },
  cancelled: { label: "Đã hủy", tone: "muted", hint: "" },
  reverting: { label: "Đang hoàn tác", tone: "warn", hint: "Đang đưa khuôn và biến thể về như trước khi áp dụng." },
  reverted: { label: "Đã hoàn tác", tone: "muted", hint: "Khuôn và biến thể đã về như trước khi áp dụng." },
};

/** Góp ý còn mở: còn việc phải làm (chưa áp dụng, chưa hủy). */
export const OPEN_STATUSES: FeedbackStatus[] = ["pending", "drafting", "proposed", "needs_human", "approved", "reverting"];
export const isOpen = (s: FeedbackStatus) => OPEN_STATUSES.includes(s);

/** Bảng chuyển trạng thái. Giáo viên: revise / approve / cancel / add_note; quản trị cấp cao: undo.
 *  Hệ thống (GitHub Actions): start_draft / propose / give_up (AI không sửa được hoặc áp dụng lỗi) / applied / reverted / undo_failed. */
const NEXT: Record<FeedbackAction, Partial<Record<FeedbackStatus, FeedbackStatus>>> = {
  add_note: { pending: "pending", needs_human: "pending" },
  revise: { proposed: "pending" },
  approve: { proposed: "approved" },
  cancel: { pending: "cancelled", proposed: "cancelled", needs_human: "cancelled" },
  start_draft: { pending: "drafting" },
  propose: { drafting: "proposed" },
  give_up: { drafting: "needs_human", approved: "needs_human" },
  applied: { approved: "applied" },
  undo: { applied: "reverting" },
  reverted: { reverting: "reverted" },
  undo_failed: { reverting: "applied" },
};
export const nextStatus = (from: FeedbackStatus, action: FeedbackAction): FeedbackStatus | null => NEXT[action][from] ?? null;

export type HistoryEntry = { at: string; by: string | null; kind: string; text: string };
export const historyEntry = (kind: string, by: string | null, text: string, at = new Date()): HistoryEntry => ({ at: at.toISOString(), by, kind, text: text.slice(0, 2000) });

/** Một câu mẫu đủ 3 ngôn ngữ, cùng dạng với kết quả build() của khuôn. */
export type SampleLang = { body: string; opts: string[]; steps: string };
export type Sample = { vi: SampleLang; en?: SampleLang; zh?: SampleLang };
/** Ảnh hưởng tới biến thể đang có nếu áp dụng: cập nhật theo khuôn mới / gỡ vì không còn hợp lệ / giữ nguyên vì đã sửa tay. */
export type Impact = { update: number; remove: number; manual: number };
/** Kết quả áp dụng (để hoàn tác): commit, các câu đã cập nhật / gỡ cùng trạng thái trước đó, trạng thái duyệt khuôn trước đó. */
export type Applied = { commit: string; at: string; updated: { id: string; prev_status: string; prev_note: string | null }[]; removed: { id: string; prev_status: string; prev_note: string | null }[]; prev_review: { status: string; note: string | null; reviewer: string | null; reviewed_at: string | null } | null; deployed: boolean };
export type Proposal = {
  summary: string; samples: Sample[]; before?: Sample[]; branch?: string; run_url?: string; patch?: string;
  /** Do máy ghi, không hiển thị: khối mã mới, khối gốc lúc AI sửa (để phát hiện khuôn đã đổi), file chứa khuôn. */
  block?: string; base_block?: string; file?: string; impact?: Impact; model?: string; applied?: Applied;
};

const isLang = (x: unknown): x is SampleLang => {
  const l = x as SampleLang;
  return !!l && typeof l.body === "string" && typeof l.steps === "string" && Array.isArray(l.opts) && l.opts.length === 4 && l.opts.every((o) => typeof o === "string");
};

/** Đề xuất do máy (GitHub Actions) gửi về: kiểm tra cấu trúc trước khi lưu và hiển thị cho giáo viên. */
export function parseProposal(x: unknown): Proposal | null {
  const p = x as Proposal;
  if (!p || typeof p.summary !== "string" || !p.summary.trim() || !Array.isArray(p.samples) || p.samples.length < 1 || p.samples.length > 20) return null;
  if (!p.samples.every((s) => isLang(s?.vi) && (s.en === undefined || isLang(s.en)) && (s.zh === undefined || isLang(s.zh)))) return null;
  const before = Array.isArray(p.before) && p.before.length === p.samples.length && p.before.every((s) => isLang(s?.vi)) ? p.before : undefined;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const impact = p.impact && typeof p.impact === "object" ? { update: n(p.impact.update), remove: n(p.impact.remove), manual: n(p.impact.manual) } : undefined;
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
  return { summary: p.summary.slice(0, 4000), samples: p.samples, before, impact, branch: str(p.branch, 200), run_url: str(p.run_url, 500), patch: str(p.patch, 50000), block: str(p.block, 20000), base_block: str(p.base_block, 20000), file: str(p.file, 200), model: str(p.model, 100) };
}
