import { test } from "node:test";
import assert from "node:assert/strict";
import { forecast, nextInterval, rateAnswer, retrievability, review, reviewedToday, streak, type Card } from "./srs.ts";

const t0 = new Date("2026-12-01T03:00:00Z"); // 10 giờ sáng giờ Việt Nam
const after = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
const gap = (c: Card) => Math.round((Date.parse(c.due) - Date.parse(c.lastReview!)) / 86_400_000);

test("retrievability: sau đúng S ngày còn nhớ 90%, khoảng ôn = S khi muốn nhớ 90%", () => {
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 1e-9);
  assert.equal(nextInterval(10), 10);
  assert.ok(nextInterval(10, 0.95) < nextInterval(10, 0.85), "muốn nhớ chắc hơn thì ôn dày hơn");
  assert.equal(nextInterval(0.2), 1, "tối thiểu 1 ngày");
  assert.equal(nextInterval(1e6), 90, "tối đa 90 ngày (ôn thi theo kỳ)");
});

test("thẻ mới: sai ôn sau 1 ngày, dễ giãn xa hơn được, được xa hơn khó", () => {
  const [a, h, g, e] = ([1, 2, 3, 4] as const).map((r) => review(null, r, t0));
  assert.equal(gap(a), 1);
  assert.ok(gap(e) > gap(g) && gap(g) > gap(h) && gap(h) >= gap(a));
  assert.ok(a.difficulty > e.difficulty, "quên thì thẻ khó hơn");
  assert.equal(a.lapses, 0, "lần đầu sai không tính là quên");
  assert.equal(g.reps, 1);
});

test("ôn đúng hạn và nhớ thì khoảng ôn tăng dần; quên thì rút ngắn và tính một lần quên", () => {
  let c = review(null, 3, t0);
  const gaps = [gap(c)];
  for (let i = 0; i < 2; i++) { c = review(c, 3, new Date(c.due)); gaps.push(gap(c)); } // 3 → 11 → 35 ngày (chưa chạm trần 90)
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], `khoảng ôn tăng: ${gaps.join(", ")}`);
  const lost = review(c, 1, new Date(c.due));
  assert.ok(gap(lost) < gaps.at(-1)!, "quên thì ôn sớm hơn");
  assert.ok(lost.stability <= c.stability);
  assert.equal(lost.lapses, 1);
  assert.equal(lost.reps, 4);
});

test("không bị kẹt độ khó (Ease Hell): sau nhiều lần Dễ thì độ khó giảm lại", () => {
  let c = review(null, 1, t0);
  for (let i = 0; i < 3; i++) c = review(c, 1, after(new Date(c.lastReview!), 1));
  const hard = c.difficulty;
  for (let i = 0; i < 4; i++) c = review(c, 4, new Date(c.due));
  assert.ok(c.difficulty < hard);
  assert.ok(c.difficulty >= 1 && hard <= 10);
});

test("rateAnswer: sai = Quên; đúng theo thời gian so với thời gian chuẩn của câu", () => {
  assert.equal(rateAnswer(false, 20, 60), 1);
  assert.equal(rateAnswer(true, 100, 60), 2);
  assert.equal(rateAnswer(true, 60, 60), 3);
  assert.equal(rateAnswer(true, 20, 60), 4);
  assert.equal(rateAnswer(true, undefined, 60), 3, "không có thời gian thì coi là Được");
  assert.equal(rateAnswer(true, 30, null), 3, "thiếu thời gian chuẩn thì dùng 60 giây");
});

test("reviewedToday: tính theo ngày giờ Việt Nam", () => {
  const c = review(null, 3, new Date("2026-12-01T16:30:00Z")); // 23:30 ngày 1/12 giờ VN
  assert.equal(reviewedToday(c, new Date("2026-12-01T16:50:00Z")), true);
  assert.equal(reviewedToday(c, new Date("2026-12-01T17:10:00Z")), false, "00:10 ngày 2/12 giờ VN là ngày mới");
  assert.equal(reviewedToday(null, t0), false);
});

test("streak: đếm ngày liên tục tới hôm nay, hoặc tới hôm qua nếu hôm nay chưa ôn", () => {
  assert.equal(streak(["2026-12-01", "2026-11-30", "2026-11-29", "2026-11-27"], t0), 3);
  assert.equal(streak(["2026-11-30", "2026-11-29"], t0), 2);
  assert.equal(streak(["2026-11-28"], t0), 0);
});

test("forecast: thẻ quá hạn tính vào hôm nay, bỏ thẻ ngoài khoảng", () => {
  const f = forecast(["2026-11-20T00:00:00Z", "2026-12-01T10:00:00Z", "2026-12-02T05:00:00Z", "2026-12-30T00:00:00Z"], t0, 7);
  assert.deepEqual(f, [2, 1, 0, 0, 0, 0, 0]);
});
