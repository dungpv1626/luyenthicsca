import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, isPastDeadline, needsReconcile, parseSepay, paymentDeadline } from "./payment.ts";

const now = new Date("2026-12-01T03:00:00Z");
const tx = (amount: number, code = "LTCABC123", incoming = true) => ({ txnId: "1", code, amount, incoming });

test("đọc webhook SePay: mã giao dịch, mã đơn trong nội dung, số tiền", () => {
  const t = parseSepay({ id: 92704, gateway: "MBBank", content: "NGUYEN VAN A chuyen tien LTCABC123 FT2633", transferType: "in", transferAmount: 199000, referenceCode: "FT2633" });
  assert.deepEqual(t, { txnId: "92704", code: "LTCABC123", amount: 199000, incoming: true });
  assert.equal(parseSepay({ content: "ltcabc123" }).code, "LTCABC123", "chữ thường");
  assert.equal(parseSepay({ content: "LTC ABC-123 thanh toan" }).code, "LTCABC123", "ngân hàng chèn dấu cách / gạch");
  assert.equal(parseSepay({ content: "chuyen tien" }).code, null);
  assert.equal(parseSepay({ transferType: "out", content: "LTCABC123" }).incoming, false);
  assert.equal(parseSepay({ referenceCode: "FT1" }).txnId, "FT1", "không có id thì dùng mã tham chiếu");
  assert.equal(parseSepay(null).txnId, null);
});

test("hạn thanh toán 30 phút", () => {
  assert.equal(paymentDeadline("2026-12-01T03:00:00Z").toISOString(), "2026-12-01T03:30:00.000Z");
  assert.ok(!isPastDeadline("2026-12-01T02:31:00Z", now));
  assert.ok(isPastDeadline("2026-12-01T02:30:00Z", now));
});

test("thanh toán đúng: kích hoạt (test 8); tiền về sau hạn đúng mã và số tiền vẫn kích hoạt (test 23)", () => {
  assert.deepEqual(decide({ status: "pending", amount_vnd: 199000 }, tx(199000), now, "2026-12-01T02:50:00Z"), { action: "pay", result: "paid" });
  assert.deepEqual(decide({ status: "pending", amount_vnd: 199000 }, tx(199000), now, "2026-12-01T01:00:00Z"), { action: "pay", result: "paid_late" });
  assert.deepEqual(decide({ status: "expired", amount_vnd: 199000 }, tx(199000), now), { action: "pay", result: "paid_late" });
});

test("lệch số tiền: Needs Review, không kích hoạt (test 24)", () => {
  assert.deepEqual(decide({ status: "pending", amount_vnd: 199000 }, tx(190000), now), { action: "review", result: "amount_mismatch" });
  assert.deepEqual(decide({ status: "pending", amount_vnd: 199000 }, tx(299000), now), { action: "review", result: "amount_mismatch" }, "thừa tiền cũng cần kiểm tra");
});

test("không kích hoạt trùng và không đổi đơn đã đóng (test 10)", () => {
  assert.deepEqual(decide({ status: "paid", amount_vnd: 199000 }, tx(199000), now), { action: "none", result: "already_paid" });
  assert.deepEqual(decide({ status: "cancelled", amount_vnd: 199000 }, tx(199000), now), { action: "none", result: "closed" });
  assert.deepEqual(decide({ status: "refunded", amount_vnd: 199000 }, tx(199000), now), { action: "none", result: "closed" });
  assert.deepEqual(decide(null, tx(199000), now), { action: "none", result: "no_order" });
  assert.deepEqual(decide({ status: "pending", amount_vnd: 199000 }, tx(199000, "LTCABC123", false), now), { action: "none", result: "outgoing" });
  assert.ok(needsReconcile("no_order") && needsReconcile("already_paid") && !needsReconcile("paid") && !needsReconcile("outgoing"));
});
