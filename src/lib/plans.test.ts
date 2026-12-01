import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_UPGRADE_VND, accessFrom, blockLowerPurchase, quotePurchase, canOpenPaidTest, chargeOf, daysLeft, hasPaidAccess, isPaidPlan, periodsFrom, pickSubjects, PLANS, planDef, planLabel, plansThatOpen, type PaidTest } from "./plans.ts";

const now = new Date("2026-12-01T03:00:00Z"); // 10:00 giờ Việt Nam
const paid = (plan: string, at: string, subjects: string[] | null = null, status = "paid") => ({ plan, status, paid_at: at, plan_subjects: subjects });

// Các loại đề trả phí có trên website (đề mô phỏng không gắn cấp; scope full = đề tổng hợp nhiều môn)
const L2_LY: PaidTest = { scope: "subject", subject: "physics", level: 2, sim: false };
const L4_LY: PaidTest = { scope: "subject", subject: "physics", level: 4, sim: false };
const SIM_LY: PaidTest = { scope: "subject", subject: "physics", level: null, sim: true };
const L3_TOAN: PaidTest = { scope: "subject", subject: "math", level: 3, sim: false };
const L2_TRUNG: PaidTest = { scope: "subject", subject: "chinese", level: 2, sim: false };
const L4_TONGHOP: PaidTest = { scope: "full", subject: null, level: 4, sim: false };
const ALL = [L2_LY, L4_LY, SIM_LY, L3_TOAN, L2_TRUNG, L4_TONGHOP];
const opens = (a: ReturnType<typeof accessFrom>) => ALL.map((t) => canOpenPaidTest(a, t));

test("bảng giá theo BRD 4.1 / 4.2: 7 gói, giá niêm yết, giá khai trương, thời hạn theo ngày", () => {
  assert.deepEqual(PLANS.map((p) => [p.code, p.priceVnd, p.salePriceVnd ?? null, p.days]), [
    ["FREE", 0, null, 0], ["B1", 149000, 119000, 90], ["B2", 249000, 199000, 90], ["B3", 349000, 299000, 90],
    ["P1", 899000, 699000, 90], ["V1", 1900000, 1490000, 180], ["V2", 2900000, 2290000, 365],
  ]);
  assert.deepEqual(PLANS.map((p) => p.rank), [0, 1, 2, 3, 4, 5, 6], "thứ hạng FREE < B1 < B2 < B3 < P1 < V1 < V2");
  assert.ok(PLANS.filter((p) => p.key !== "free").every((p) => p.forSale && chargeOf(p) === p.salePriceVnd));
  assert.deepEqual(PLANS.map((p) => p.tutorPerDay), [3, 10, 10, 10, 30, 100, 100], "hạn mức AI giải đáp BRD 11.1");
  assert.equal(planLabel("b2", ["math", "physics"], (s) => ({ math: "Toán", physics: "Vật lý" })[s] ?? s), "Basic 2 môn (Toán, Vật lý)");
  assert.ok(!isPaidPlan("free") && isPaidPlan("v2") && !isPaidPlan("tron_bo"));
});

test("chọn môn Basic: đúng số môn, không trùng, trong 4 môn (có Tiếng Trung)", () => {
  assert.deepEqual(pickSubjects("b2", ["physics", "math"]), ["math", "physics"]);
  assert.deepEqual(pickSubjects("b3", ["chinese", "math", "chemistry"]), ["math", "chemistry", "chinese"]);
  assert.equal(pickSubjects("b2", ["math"]), null, "thiếu môn");
  assert.equal(pickSubjects("b1", ["math", "physics"]), null, "thừa môn");
  assert.equal(pickSubjects("b2", ["math", "math"]), null, "trùng môn");
  assert.equal(pickSubjects("b1", ["history"]), null, "môn không có");
  assert.deepEqual(pickSubjects("p1", []), [], "Premium không chọn môn");
  assert.equal(pickSubjects("p1", ["math"]), null);
});

test("thời hạn = kích hoạt + N × 24 giờ (BRD 10.1, ví dụ VIP 6 tháng)", () => {
  const [p] = periodsFrom([paid("v1", "2026-12-01T03:00:00Z")]);
  assert.equal(p.end.toISOString(), "2027-05-30T03:00:00.000Z"); // 30/05/2027 10:00 giờ Việt Nam
  assert.equal(periodsFrom([paid("b1", "2026-12-01T03:00:00Z", ["math"])])[0].end.toISOString(), "2027-03-01T03:00:00.000Z");
});

test("Basic mở đúng các môn đã chọn (test 2–4, 22); Premium / VIP mở toàn bộ (test 5–7)", () => {
  assert.deepEqual(opens(accessFrom([paid("b1", "2026-11-20T00:00:00Z", ["physics"])], now)), [true, true, true, false, false, false]);
  assert.deepEqual(opens(accessFrom([paid("b2", "2026-11-20T00:00:00Z", ["physics", "chinese"])], now)), [true, true, true, false, true, false]);
  assert.deepEqual(opens(accessFrom([paid("b3", "2026-11-20T00:00:00Z", ["math", "physics", "chinese"])], now)), [true, true, true, true, true, false], "đề tổng hợp nhiều môn vẫn cần Premium");
  for (const k of ["p1", "v1", "v2"]) assert.ok(opens(accessFrom([paid(k, "2026-11-20T00:00:00Z")], now)).every(Boolean), k);
  const v = accessFrom([paid("v1", "2026-11-20T00:00:00Z")], now);
  assert.ok(v.vipUntil && v.tutorPerDay === 100);
  assert.equal(accessFrom([paid("p1", "2026-11-20T00:00:00Z")], now).vipUntil, null);
});

test("chỉ đơn đã thanh toán còn hạn mới mở quyền; hết hạn về FREE (test 9, 12)", () => {
  const free = accessFrom([], now);
  assert.equal(free.plan, "free"); assert.equal(free.tutorPerDay, 3); assert.ok(!hasPaidAccess(free));
  assert.ok(!opens(accessFrom([paid("p1", "2026-11-20T00:00:00Z", null, "pending")], now)).some(Boolean), "chưa thanh toán");
  assert.ok(!opens(accessFrom([paid("p1", "2026-11-20T00:00:00Z", null, "refunded")], now)).some(Boolean), "đã hoàn tiền");
  const expired = accessFrom([paid("p1", "2026-08-01T00:00:00Z")], now); // hết hạn 30/10
  assert.equal(expired.plan, "free"); assert.ok(!hasPaidAccess(expired));
});

test("mua lại cùng gói khi còn hạn: cộng nối sau ngày hết hạn (BRD 10.2, test 13)", () => {
  // Basic còn 20 ngày, mua thêm 90 ngày → còn 110 ngày
  const first = new Date(now.getTime() - 70 * 86400000).toISOString();
  const a = accessFrom([paid("b1", first, ["math"]), paid("b1", now.toISOString(), ["math"])], now);
  assert.equal(daysLeft(a.endsAt, now), 110);
  assert.equal(daysLeft(a.subjects.math ?? null, now), 110);
  // gói đã hết hạn rồi mới mua lại: tính từ lúc thanh toán
  const b = accessFrom([paid("b1", "2026-01-01T00:00:00Z", ["math"]), paid("b1", now.toISOString(), ["math"])], now);
  assert.equal(daysLeft(b.endsAt, now), 90);
  // khác môn thì không cộng nối, hai quyền song song
  const c = accessFrom([paid("b1", first, ["math"]), paid("b1", now.toISOString(), ["physics"])], now);
  assert.equal(daysLeft(c.subjects.math ?? null, now), 20); assert.equal(daysLeft(c.subjects.physics ?? null, now), 90);
});

test("chặn mua gói hạng thấp hơn khi gói hạng cao còn hạn (test 26); gia hạn và nâng hạng được phép", () => {
  const prem = accessFrom([paid("p1", "2026-11-20T00:00:00Z")], now);
  assert.ok(blockLowerPurchase(prem, "b1"));
  assert.equal(blockLowerPurchase(prem, "p1"), null);
  assert.equal(blockLowerPurchase(prem, "v1"), null);
  assert.equal(blockLowerPurchase(accessFrom([], now), "b1"), null);
});

test("gợi ý gói mở đề đang khóa khớp quy tắc mở đề", () => {
  assert.deepEqual(plansThatOpen(SIM_LY), ["b1", "b2", "b3", "p1", "v1", "v2"]);
  assert.deepEqual(plansThatOpen(L4_TONGHOP), ["p1", "v1", "v2"]);
  assert.equal(planDef("b3").subjectCount, 3);
});

const ago = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
const order = (id: string, plan: string, at: string, amount: number, subjects: string[] | null = null, ended_at: string | null = null) => ({ id, plan, status: "paid", paid_at: at, amount_vnd: amount, plan_subjects: subjects, ended_at });

test("nâng cấp theo ví dụ BRD 10.3: Premium 699k dùng 30 ngày còn 60 → quy đổi 466k (test 14, 25)", () => {
  const q = quotePurchase([order("o1", "p1", ago(30), 699000)], "v1", [], now, 1900000);
  assert.equal(q.type, "upgrade"); assert.equal(q.credit, 466000); assert.equal(q.payable, 1434000);
  assert.deepEqual(q.endOrders, ["o1"]); assert.equal(q.from, "p1");
  // với giá khai trương hiện hành của VIP 6 tháng
  assert.equal(quotePurchase([order("o1", "p1", ago(30), 699000)], "v1", [], now).payable, 1490000 - 466000);
});

test("nâng cấp: làm tròn ngày xuống, tiền lên bội 1.000đ, tối thiểu 10.000đ; gói tặng 0đ không quy đổi", () => {
  // Basic 1 môn 119k, dùng 10,5 ngày → còn 79 ngày (làm tròn xuống): 119000×79/90 = 104455
  const q = quotePurchase([order("o1", "b1", new Date(now.getTime() - 10.5 * 86400000).toISOString(), 119000, ["math"])], "b2", ["math", "physics"], now);
  assert.equal(q.credit, 104455); assert.equal(q.payable, 95000); // 199000 − 104455 = 94545 → 95.000
  // VIP 6 tháng 1.490k dùng 1 ngày → còn 179/180 = 1.481.722đ; lên VIP 12 tháng 2.290k → 808.278 → 809.000đ
  assert.equal(quotePurchase([order("o1", "v1", ago(1), 1490000)], "v2", [], now).payable, 809000);
  assert.equal(quotePurchase([order("o1", "p1", ago(0), 899000)], "b1", ["math"], now).type, "new", "gói thấp hơn không phải nâng cấp (bị chặn riêng)");
  const gift = quotePurchase([order("t1", "b1", ago(5), 0, ["math"])], "p1", [], now);
  assert.equal(gift.credit, 0); assert.equal(gift.payable, 699000); assert.deepEqual(gift.endOrders, ["t1"], "gói tặng vẫn kết thúc khi nâng cấp");
  const tiny = quotePurchase([order("o1", "p1", ago(0), 899000)], "v1", [], now, 900000);
  assert.equal(tiny.payable, MIN_UPGRADE_VND, "quy đổi gần bằng giá mới → tối thiểu 10.000đ");
});

test("nâng cấp tính cả kỳ cộng nối chưa tới; gia hạn đúng gói trả đủ giá", () => {
  const stacked = [order("o1", "b1", ago(80), 119000, ["math"]), order("o2", "b1", ago(1), 119000, ["math"])];
  const q = quotePurchase(stacked, "p1", [], now);
  // o1 còn 10 ngày → 13222; o2 chưa bắt đầu, còn đủ 90 ngày → 119000
  assert.equal(q.credit, Math.floor(119000 * 10 / 90) + 119000); assert.deepEqual(q.endOrders.sort(), ["o1", "o2"]);
  const r = quotePurchase(stacked, "b1", ["math"], now);
  assert.equal(r.type, "renew"); assert.equal(r.payable, 119000);
  assert.equal(quotePurchase(stacked, "b1", ["physics"], now).type, "new");
});

test("gói đã nâng cấp kết thúc ngay lúc đơn mới kích hoạt", () => {
  const a = accessFrom([order("o1", "b1", ago(30), 119000, ["math"], ago(1)), order("o2", "p1", ago(1), 580000)], now);
  assert.equal(a.plan, "p1"); assert.equal(a.subjects.math, undefined);
  assert.equal(accessFrom([order("o1", "b1", ago(30), 119000, ["math"], ago(1))], now).plan, "free");
});
