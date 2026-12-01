// Quy tắc xử lý thanh toán chuyển khoản (BRD v1.1 mục 8.2, 9.2, 9.3). File thuần để test được; phần DB ở orders.ts và webhook.

/** Hạn thanh toán của đơn chờ (BRD 8.2, đề xuất 30 phút). */
export const PAYMENT_WINDOW_MIN = 30;
export type OrderStatus = "pending" | "paid" | "cancelled" | "refunded" | "expired" | "needs_review";

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: "warn" | "ok" | "bad" | "muted" | "info" }> = {
  pending: { label: "Chờ thanh toán", tone: "info" },
  paid: { label: "Đã thu", tone: "ok" },
  needs_review: { label: "Cần kiểm tra", tone: "bad" },
  expired: { label: "Hết hạn thanh toán", tone: "muted" },
  cancelled: { label: "Đã hủy", tone: "muted" },
  refunded: { label: "Đã hoàn", tone: "warn" },
};

export const paymentDeadline = (createdAt: string | Date) => new Date(new Date(createdAt).getTime() + PAYMENT_WINDOW_MIN * 60000);
/** Đơn chờ đã quá hạn thanh toán chưa (đơn được chuyển sang expired khi có người xem / tạo đơn, không cần tác vụ định kỳ). */
export const isPastDeadline = (createdAt: string | Date, now = new Date()) => paymentDeadline(createdAt) <= now;

export type Transfer = { txnId: string | null; code: string | null; amount: number; incoming: boolean };
export const ORDER_CODE = /LTC[A-Z0-9]{6}/;

/** Đọc webhook SePay: id giao dịch, mã đơn trong nội dung chuyển khoản (hoặc trường code), số tiền, chiều tiền. */
export function parseSepay(body: unknown): Transfer {
  const b = (body ?? {}) as Record<string, unknown>;
  const text = `${b.code ?? ""} ${b.content ?? ""} ${b.description ?? ""}`.toUpperCase().replace(/[^A-Z0-9]+/g, " ");
  // Ưu tiên mã nằm liền trong nội dung; chỉ ghép bỏ dấu cách khi ngân hàng chèn khoảng trắng / gạch vào giữa mã
  const code = text.match(ORDER_CODE)?.[0] ?? text.replace(/\s+/g, "").match(ORDER_CODE)?.[0] ?? null;
  const id = b.id ?? b.referenceCode;
  const amount = Number(b.transferAmount ?? b.amount ?? 0);
  return { txnId: id === undefined || id === null || id === "" ? null : String(id), code, amount: Number.isFinite(amount) ? Math.round(amount) : 0, incoming: b.transferType !== "out" };
}

export type MatchOrder = { status: string; amount_vnd: number } | null;
export type Decision =
  | { action: "pay"; result: "paid" | "paid_late" }
  | { action: "review"; result: "amount_mismatch" }
  | { action: "none"; result: "no_order" | "already_paid" | "closed" | "outgoing" };

/**
 * Quyết định với một khoản tiền vào (BRD 9.3):
 * - đúng mã đơn, đúng số tiền, đơn đang chờ → kích hoạt (paid);
 * - đơn đã quá hạn nhưng tiền về đúng mã và đúng số tiền → vẫn kích hoạt, vì tiền đã vào tài khoản công ty (paid_late);
 * - lệch số tiền (thiếu hoặc thừa) → Needs Review, không kích hoạt tự động;
 * - không thấy đơn → lưu để đối soát; đơn đã thu / đã hủy / đã hoàn → không đổi đơn, lưu để quản trị xử lý.
 */
export function decide(order: MatchOrder, t: Transfer, now = new Date(), createdAt?: string): Decision {
  if (!t.incoming) return { action: "none", result: "outgoing" };
  if (!order) return { action: "none", result: "no_order" };
  if (order.status === "paid") return { action: "none", result: "already_paid" };
  if (order.status !== "pending" && order.status !== "expired" && order.status !== "needs_review") return { action: "none", result: "closed" };
  if (t.amount !== order.amount_vnd) return { action: "review", result: "amount_mismatch" };
  const late = order.status === "expired" || (createdAt ? isPastDeadline(createdAt, now) : false);
  return { action: "pay", result: late ? "paid_late" : "paid" };
}

export const WEBHOOK_RESULT: Record<string, string> = {
  received: "Chưa xử lý xong", paid: "Đã kích hoạt", paid_late: "Kích hoạt (tiền về sau hạn)", amount_mismatch: "Lệch số tiền", no_order: "Không tìm thấy đơn",
  already_paid: "Đơn đã thu trước đó", closed: "Đơn đã hủy / hoàn", outgoing: "Tiền ra", assigned: "Đã gán tay vào đơn",
};
/** Giao dịch cần quản trị đối soát (tiền vào nhưng chưa kích hoạt được). */
export const needsReconcile = (result: string) => result === "received" || result === "amount_mismatch" || result === "no_order" || result === "already_paid" || result === "closed";
