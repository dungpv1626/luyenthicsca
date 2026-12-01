// Hỗ trợ VIP (BRD v1.1 mục 12): loại yêu cầu, trạng thái, định mức buổi tư vấn. File thuần để test được.
import { periodsFrom, planDef, type PaidPlan, type PlanOrder } from "./plans.ts";

export const TICKET_TYPES = {
  SUP01: "Hỗ trợ học tập CSCA",
  SUP02: "Tư vấn lộ trình học",
  SUP03: "Tư vấn trường và ngành",
  SUP04: "Tư vấn hồ sơ du học",
  SUP05: "Rà soát hồ sơ",
  SUP06: "Hỗ trợ kỹ thuật",
} as const;
export type TicketType = keyof typeof TICKET_TYPES;
export const isTicketType = (x: unknown): x is TicketType => typeof x === "string" && x in TICKET_TYPES;

export const TICKET_STATUS = {
  new: { label: "Mới gửi", tone: "warn" },
  assigned: { label: "Đã phân công", tone: "info" },
  in_progress: { label: "Đang xử lý", tone: "info" },
  waiting_student: { label: "Chờ học viên bổ sung", tone: "warn" },
  resolved: { label: "Đã xử lý", tone: "ok" },
  closed: { label: "Đã đóng", tone: "muted" },
} as const;
export type TicketStatus = keyof typeof TICKET_STATUS;
export const isTicketStatus = (x: unknown): x is TicketStatus => typeof x === "string" && x in TICKET_STATUS;
/** Yêu cầu cần nhân viên làm (để đếm việc ở trang quản trị). */
export const STAFF_TODO: TicketStatus[] = ["new", "assigned", "in_progress"];

/** Buổi tư vấn có định mức (BRD 12.2). Hỗ trợ học tập qua hệ thống/Zalo không giới hạn. */
export const SESSION_KINDS = { lo_trinh: "Tư vấn lộ trình học", dinh_huong: "Tư vấn định hướng du học", ra_soat: "Rà soát hồ sơ ban đầu" } as const;
export type SessionKind = keyof typeof SESSION_KINDS;
export const isSessionKind = (x: unknown): x is SessionKind => typeof x === "string" && x in SESSION_KINDS;
export const VIP_QUOTA: Partial<Record<PaidPlan, Record<SessionKind, number>>> = {
  v1: { lo_trinh: 2, dinh_huong: 1, ra_soat: 1 },
  v2: { lo_trinh: 4, dinh_huong: 2, ra_soat: 1 },
};
/** Loại yêu cầu gợi ý loại buổi tư vấn sẽ trừ khi nhân viên ghi nhận. */
export const TYPE_SESSION: Partial<Record<TicketType, SessionKind>> = { SUP02: "lo_trinh", SUP03: "dinh_huong", SUP04: "dinh_huong", SUP05: "ra_soat" };

export type Usage = { kind: string; used_at: string };
export type VipState = {
  active: boolean;
  until: string | null;
  /** Mốc bắt đầu chuỗi VIP hiện tại (buổi đã dùng từ mốc này được trừ vào định mức). */
  since: string | null;
  quota: Record<SessionKind, { total: number; used: number; left: number }>;
};

/**
 * Định mức buổi tư vấn của học viên (BRD 12.2):
 * - cộng định mức của mọi kỳ VIP còn hạn (gia hạn cùng loại → cộng đủ định mức gói mới);
 * - nâng cấp VIP 6 → 12 tháng: kỳ cũ kết thúc, định mức theo gói mới, buổi đã dùng trong kỳ cũ vẫn tính (= cộng phần chênh lệch);
 * - buổi chưa dùng hết hạn cùng gói, không bảo lưu (hết VIP thì không còn định mức).
 */
export function vipState(orders: PlanOrder[], usage: Usage[], now = new Date()): VipState {
  const t = now.getTime();
  const vip = periodsFrom(orders).filter((p) => planDef(p.plan).vip && p.end.getTime() > p.start.getTime());
  const live = vip.filter((p) => p.end.getTime() > t);
  const zero = () => ({ lo_trinh: { total: 0, used: 0, left: 0 }, dinh_huong: { total: 0, used: 0, left: 0 }, ra_soat: { total: 0, used: 0, left: 0 } });
  if (!live.some((p) => p.start.getTime() <= t)) return { active: false, until: null, since: null, quota: zero() };
  // Mốc chuỗi: lùi về các kỳ VIP liền trước (kết thúc ngay lúc kỳ sau bắt đầu, vd do nâng cấp)
  let since = Math.min(...live.map((p) => p.start.getTime()));
  for (let moved = true; moved; ) {
    moved = false;
    for (const p of vip) if (p.start.getTime() < since && p.end.getTime() >= since - 60000) { since = p.start.getTime(); moved = true; }
  }
  const quota = zero();
  for (const p of live) for (const k of Object.keys(quota) as SessionKind[]) quota[k].total += VIP_QUOTA[p.plan]?.[k] ?? 0;
  for (const u of usage) if (isSessionKind(u.kind) && Date.parse(u.used_at) >= since) quota[u.kind].used++;
  for (const k of Object.keys(quota) as SessionKind[]) quota[k].left = Math.max(0, quota[k].total - quota[k].used);
  return { active: true, until: new Date(Math.max(...live.map((p) => p.end.getTime()))).toISOString(), since: new Date(since).toISOString(), quota };
}
