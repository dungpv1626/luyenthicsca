import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFrom } from "./plans.ts";
import { FREE_PRACTICE_PER_DAY, countLimited, grantPractice, practiceUnlimited } from "./practice-limit.ts";

const at = new Date().toISOString();
const free = accessFrom([]);
const basicMath = accessFrom([{ plan: "b1", plan_subjects: ["math"], status: "paid", paid_at: at }]);
const premium = accessFrom([{ plan: "p1", status: "paid", paid_at: at }]);

test("practiceUnlimited: Premium mọi môn, Basic chỉ môn đã chọn, Miễn phí không", () => {
  assert.equal(practiceUnlimited(premium, "physics"), true);
  assert.equal(practiceUnlimited(premium, null), true);
  assert.equal(practiceUnlimited(basicMath, "math"), true);
  assert.equal(practiceUnlimited(basicMath, "physics"), false);
  assert.equal(practiceUnlimited(basicMath, null), false, "không chọn môn → áp giới hạn");
  assert.equal(practiceUnlimited(free, "math"), false);
});

test("countLimited: chỉ đếm câu môn chưa mở", () => {
  assert.equal(countLimited(free, ["math", "physics", "math"]), 3);
  assert.equal(countLimited(basicMath, ["math", "physics", "math"]), 1);
  assert.equal(countLimited(premium, ["math", "physics"]), 0);
});

test("grantPractice: gói Miễn phí chỉ câu Dễ, cắt theo phần còn lại, hết lượt thì từ chối", () => {
  assert.deepEqual(grantPractice({ unlimited: false, usedToday: 0, count: 20, difficulty: "hard" }), { ok: false, reason: "hard" });
  assert.deepEqual(grantPractice({ unlimited: false, usedToday: 0, count: 20, difficulty: "medium" }), { ok: false, reason: "hard" });
  assert.deepEqual(grantPractice({ unlimited: false, usedToday: 0, count: 20 }), { ok: true, count: 20, difficulties: ["easy"], limited: true });
  assert.deepEqual(grantPractice({ unlimited: false, usedToday: 15, count: 10, difficulty: "easy" }), { ok: true, count: 5, difficulties: ["easy"], limited: true });
  assert.deepEqual(grantPractice({ unlimited: false, usedToday: FREE_PRACTICE_PER_DAY, count: 10 }), { ok: false, reason: "quota" });
});

test("grantPractice: không giới hạn thì giữ nguyên yêu cầu, kể cả câu Khó", () => {
  assert.deepEqual(grantPractice({ unlimited: true, usedToday: 999, count: 50, difficulty: "hard" }), { ok: true, count: 50, difficulties: ["hard"], limited: false });
  assert.deepEqual(grantPractice({ unlimited: true, usedToday: 0, count: 10 }), { ok: true, count: 10, difficulties: undefined, limited: false });
});
