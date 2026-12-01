import { adminDb } from "./supabase/admin";
import { PAYMENT_WINDOW_MIN, type OrderStatus } from "./payment";

type Change = { actor?: string | null; note?: string; patch?: Record<string, unknown> };

/** Đổi trạng thái đơn có điều kiện (chỉ khi đơn đang ở một trong `from`) và ghi lịch sử order_events. Trả về số đơn đã đổi. */
export async function changeOrderStatus(match: { id?: string; code?: string }, from: OrderStatus[], to: OrderStatus, c: Change = {}) {
  const db = adminDb();
  let sel = db.from("orders").select("id, status").in("status", from);
  if (match.id) sel = sel.eq("id", match.id);
  if (match.code) sel = sel.eq("code", match.code);
  const { data: rows } = await sel.limit(1);
  const row = rows?.[0];
  if (!row) return 0;
  const { data, error } = await db.from("orders").update({ ...c.patch, status: to }).eq("id", row.id).eq("status", row.status).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) return 0;
  await db.from("order_events").insert({ order_id: row.id, actor: c.actor ?? null, from_status: row.status, to_status: to, note: c.note?.slice(0, 500) ?? null });
  return 1;
}

/**
 * Nơi DUY NHẤT đánh dấu đơn đã thu (webhook hoặc quản trị xác nhận tay). Chỉ đổi đơn đang chờ / quá hạn / cần kiểm tra,
 * nên gọi lại nhiều lần không kích hoạt trùng. `ref` = mã giao dịch ngân hàng (duy nhất trong orders.payment_ref).
 */
export async function markOrderPaid(match: { id?: string; code?: string }, c: { actor?: string | null; ref?: string | null; note?: string } = {}) {
  const now = new Date().toISOString();
  const n = await changeOrderStatus(match, ["pending", "expired", "needs_review"], "paid", { actor: c.actor, note: c.note ?? (c.actor ? "Quản trị xác nhận đã thu" : "Webhook SePay"), patch: { paid_at: now, ...(c.ref ? { payment_ref: c.ref } : {}) } });
  if (n) await endUpgradedOrders(match, now);
  return n;
}

/** Đơn nâng cấp vừa kích hoạt: các gói cũ đã quy đổi kết thúc ngay (BRD 10.3). Chỉ đơn của cùng học viên, chưa kết thúc. */
async function endUpgradedOrders(match: { id?: string; code?: string }, at: string) {
  const db = adminDb();
  let q = db.from("orders").select("id, user_id, code, credit_from").eq("order_type", "upgrade");
  if (match.id) q = q.eq("id", match.id);
  if (match.code) q = q.eq("code", match.code);
  const { data } = await q.maybeSingle();
  if (!data?.credit_from?.length) return;
  const { data: ended } = await db.from("orders").update({ ended_at: at }).in("id", data.credit_from).eq("user_id", data.user_id).is("ended_at", null).select("id");
  if (ended?.length) await db.from("order_events").insert(ended.map((o) => ({ order_id: o.id, from_status: "paid", to_status: "paid", note: `Kết thúc sớm do nâng cấp (đơn ${data.code})` })));
}

/** Chuyển các đơn chờ quá hạn thanh toán sang "expired" (BRD 8.2). Gọi khi có người xem đơn / tạo đơn, không cần tác vụ định kỳ. */
export async function expireStaleOrders(userId?: string) {
  const db = adminDb();
  let q = db.from("orders").update({ status: "expired" }).eq("status", "pending").lt("created_at", new Date(Date.now() - PAYMENT_WINDOW_MIN * 60000).toISOString());
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q.select("id");
  if (data?.length) await db.from("order_events").insert(data.map((o) => ({ order_id: o.id, from_status: "pending", to_status: "expired", note: `Quá ${PAYMENT_WINDOW_MIN} phút chưa thanh toán` })));
  return data?.length ?? 0;
}

/** Mã đơn = nội dung chuyển khoản: LTC + 6 ký tự ngẫu nhiên (bỏ O/0/I/1 cho học viên khỏi gõ nhầm). Cột code là unique. */
export function newOrderCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "LTC" + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => A[x % A.length]).join("");
}
