import { test } from "node:test";
import assert from "node:assert/strict";
import { TYPE_SESSION, isTicketType, vipState } from "./vip.ts";

const now = new Date("2026-12-01T03:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
const order = (id: string, plan: string, at: string, ended_at: string | null = null) => ({ id, plan, status: "paid", paid_at: at, amount_vnd: 1490000, plan_subjects: null, ended_at });
const used = (kind: string, at: string) => ({ kind, used_at: at });

test("không VIP (Premium, hết hạn VIP) thì không có quyền hỗ trợ (test 18)", () => {
  assert.equal(vipState([order("o1", "p1", ago(10))], [], now).active, false);
  assert.equal(vipState([order("o1", "v1", ago(200))], [], now).active, false, "VIP 6 tháng đã hết hạn");
  assert.equal(vipState([], [], now).quota.lo_trinh.total, 0);
});

test("định mức VIP 6 / 12 tháng và trừ buổi đã dùng", () => {
  const v1 = vipState([order("o1", "v1", ago(10))], [used("lo_trinh", ago(5))], now);
  assert.ok(v1.active);
  assert.deepEqual(v1.quota.lo_trinh, { total: 2, used: 1, left: 1 });
  assert.deepEqual(v1.quota.dinh_huong, { total: 1, used: 0, left: 1 });
  assert.equal(vipState([order("o1", "v2", ago(10))], [], now).quota.lo_trinh.total, 4);
  // buổi dùng trước khi có VIP hiện tại không tính
  assert.equal(vipState([order("o1", "v1", ago(10))], [used("lo_trinh", ago(400))], now).quota.lo_trinh.used, 0);
});

test("nâng cấp VIP 6 → 12 tháng sau khi dùng 1 buổi: cộng chênh lệch, giữ buổi đã dùng (test 29)", () => {
  const s = vipState([order("o1", "v1", ago(30), ago(2)), order("o2", "v2", ago(2))], [used("lo_trinh", ago(20))], now);
  assert.deepEqual(s.quota.lo_trinh, { total: 4, used: 1, left: 3 });
  assert.equal(s.since, ago(30));
});

test("gia hạn VIP cùng loại: cộng đủ định mức gói mới", () => {
  const s = vipState([order("o1", "v1", ago(10)), order("o2", "v1", ago(1))], [], now);
  assert.equal(s.quota.lo_trinh.total, 4); assert.equal(s.quota.ra_soat.total, 2);
});

test("loại yêu cầu", () => {
  assert.ok(isTicketType("SUP04") && !isTicketType("SUP09"));
  assert.equal(TYPE_SESSION.SUP05, "ra_soat");
});
