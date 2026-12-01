import { test } from "node:test";
import assert from "node:assert/strict";
import { mixFor, pickPractice, poolAccuracy, quotas, type Cand } from "./practice-pick.ts";

const seq = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const make = (n: number, subject = "math", difficulty = "medium", p = "q") => Array.from({ length: n }, (_, i): Cand => ({ id: `${p}${i}`, subject, difficulty }));

test("quotas: tổng đúng bằng số câu, chia theo tỉ lệ", () => {
  assert.deepEqual(quotas({ easy: 50, medium: 40, hard: 10 }, 10), { easy: 5, medium: 4, hard: 1 });
  const q = quotas({ easy: 15, medium: 45, hard: 40 }, 20);
  assert.equal(q.easy + q.medium + q.hard, 20);
  assert.deepEqual(q, { easy: 3, medium: 9, hard: 8 });
});

test("mixFor: yếu nhiều câu dễ, vững nhiều câu khó, chưa đủ dữ liệu dùng mặc định", () => {
  assert.ok(mixFor(40).easy > mixFor(90).easy);
  assert.ok(mixFor(90).hard > mixFor(40).hard);
  assert.deepEqual(mixFor(null), { easy: 30, medium: 50, hard: 20 });
});

test("poolAccuracy: chỉ tính câu thuộc bể, cần tối thiểu 5 câu đã làm", () => {
  const answered = new Set(["a", "b", "c", "d", "x"]), wrong = new Set(["a"]);
  assert.equal(poolAccuracy(["a", "b", "c", "d"], answered, wrong), null, "4 câu chưa đủ");
  assert.equal(poolAccuracy(["a", "b", "c", "d", "x", "y"], answered, wrong), 80);
});

test("ưu tiên câu chưa làm đúng gần đây, hết câu mới mới lấy lại câu cũ", () => {
  const pool = make(15);
  const seen = new Set(pool.slice(0, 10).map((c) => c.id));
  const ids = pickPractice(pool, { count: 10, seen, rand: seq() });
  assert.equal(ids.length, 10);
  assert.equal(ids.filter((id) => !seen.has(id)).length, 5, "lấy đủ 5 câu mới trước");
  const ids2 = pickPractice(pool, { count: 5, seen, mix: mixFor(null), rand: seq(7) });
  assert.ok(ids2.every((id) => !seen.has(id)), "đủ câu mới thì không lấy câu cũ");
});

test("chia độ khó theo tỉ lệ khi đủ câu, xếp dễ → khó, bù độ khó thiếu bằng độ khó khác", () => {
  const pool = [...make(20, "math", "easy", "e"), ...make(20, "math", "medium", "m"), ...make(20, "math", "hard", "h")];
  const ids = pickPractice(pool, { count: 10, mix: mixFor(30), rand: seq(3) });
  assert.deepEqual(ids.map((id) => id[0]).join(""), "eeeeemmmmh");
  const noHard = [...make(20, "math", "easy", "e"), ...make(20, "math", "medium", "m")];
  const ids2 = pickPractice(noHard, { count: 10, mix: mixFor(95), rand: seq(3) });
  assert.equal(ids2.length, 10, "không có câu khó vẫn đủ 10 câu");
  assert.equal(new Set(ids2).size, 10, "không trùng câu");
});

test("nhiều môn: chia đều theo môn, không áp tỉ lệ độ khó", () => {
  const pool = [...make(10, "math", "easy", "m"), ...make(10, "physics", "hard", "p")];
  const ids = pickPractice(pool, { count: 6, mix: mixFor(null), rand: seq(5) });
  assert.equal(ids.filter((id) => id[0] === "m").length, 3);
  assert.equal(ids.filter((id) => id[0] === "p").length, 3);
});

test("bể nhỏ hơn số câu: trả hết bể, không lỗi", () => {
  assert.equal(pickPractice(make(4), { count: 20, mix: mixFor(null) }).length, 4);
  assert.deepEqual(pickPractice([], { count: 10 }), []);
});
