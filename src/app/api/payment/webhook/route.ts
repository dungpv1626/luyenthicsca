import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";
import { changeOrderStatus, markOrderPaid } from "@/lib/orders";
import { decide, parseSepay } from "@/lib/payment";

/**
 * Webhook xác nhận chuyển khoản SePay (BRD v1.1 mục 9.2):
 * Header: Authorization: Apikey <PAYMENT_WEBHOOK_KEY>
 * Body SePay: { id, gateway, transactionDate, accountNumber, content, transferType: "in"|"out", transferAmount, referenceCode, … }
 * Thứ tự: xác thực → lưu nguyên bản vào payment_webhooks (mã giao dịch duy nhất: gửi lại thì bỏ qua) → tìm đơn theo mã
 * → so số tiền (lệch thì Needs Review) → kích hoạt đúng một lần (markOrderPaid chỉ đổi đơn chưa thu; payment_ref duy nhất).
 * Luôn trả 200 khi đã xác thực để SePay không gửi lại vô hạn; trường hợp không kích hoạt được nằm trong hàng đối soát ở /admin/orders.
 */
export async function POST(req: Request) {
  const key = process.env.PAYMENT_WEBHOOK_KEY;
  const got = (req.headers.get("authorization") ?? "").replace(/^Apikey\s+/i, "");
  if (!key || got.length !== key.length || !timingSafeEqual(Buffer.from(got), Buffer.from(key))) {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ success: false }, { status: 400 });
  const t = parseSepay(body);
  const db = adminDb();

  // 1) Lưu nguyên bản. Trùng mã giao dịch (SePay gửi lại) → đã xử lý trước đó, bỏ qua.
  const { data: log, error } = await db.from("payment_webhooks")
    .insert({ provider: "sepay", provider_txn_id: t.txnId, order_code: t.code, amount_vnd: t.amount, result: "received", payload: body })
    .select("id").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ success: true, duplicate: true });
    return NextResponse.json({ success: false }, { status: 500 }); // lỗi DB: để SePay gửi lại
  }

  // 2) Tìm đơn và quyết định.
  const { data: order } = t.code ? await db.from("orders").select("id, status, amount_vnd, created_at").eq("code", t.code).maybeSingle() : { data: null };
  const d = decide(order, t, new Date(), order?.created_at);
  let result: string = d.result;
  if (d.action === "pay") {
    try {
      const n = await markOrderPaid({ id: order!.id }, { ref: t.txnId, note: d.result === "paid_late" ? "Webhook SePay: tiền về sau hạn thanh toán" : "Webhook SePay" });
      if (!n) result = "already_paid"; // vừa có tiến trình khác xác nhận đơn này
    } catch {
      result = "already_paid"; // payment_ref trùng: giao dịch này đã ghi cho đơn khác
    }
  } else if (d.action === "review") {
    await changeOrderStatus({ id: order!.id }, ["pending", "expired"], "needs_review", { note: `Webhook SePay: nhận ${t.amount.toLocaleString("vi-VN")}đ, đơn ${order!.amount_vnd.toLocaleString("vi-VN")}đ` });
  }
  await db.from("payment_webhooks").update({ result, order_id: order?.id ?? null }).eq("id", log.id);
  return NextResponse.json({ success: true, result });
}
