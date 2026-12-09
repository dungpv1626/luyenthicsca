import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSession, DECKS, fmtDays, frontKey, parseImport, previewIntervals } from "./flashcards.ts";
import { review } from "./srs.ts";

const now = new Date("2026-12-01T03:00:00Z");

test("previewIntervals: Quên < Khó ≤ Được < Dễ, cả thẻ mới lẫn thẻ cũ", () => {
  const p = previewIntervals(null, now);
  assert.equal(p[1], 1);
  assert.ok(p[1] <= p[2] && p[2] < p[3] && p[3] < p[4]);
  const old = review(review(null, 3, now), 3, new Date("2026-12-04T03:00:00Z"));
  const q = previewIntervals(old, new Date(old.due));
  assert.ok(q[1] < q[2] && q[2] < q[3] && q[3] <= q[4]);
});

test("fmtDays", () => {
  assert.equal(fmtDays(3), "3 ngày");
  assert.equal(fmtDays(21), "3 tuần");
  assert.equal(fmtDays(90), "3 tháng");
});

test("buildSession: thẻ đến hạn trước, thẻ mới xen kẽ trong hạn mức, không quá max", () => {
  const due = ["d1", "d2", "d3", "d4"], fresh = ["n1", "n2", "n3"];
  assert.deepEqual(buildSession(due, fresh, 2), ["d1", "d2", "n1", "d3", "d4", "n2"]);
  assert.deepEqual(buildSession([], fresh, 5), ["n1", "n2", "n3"]);
  assert.deepEqual(buildSession(due, fresh, 0), due);
  assert.equal(buildSession(due, fresh, 3, 5).length, 5);
});

test("parseImport: dấu | hoặc Tab, bỏ dòng trống, chú thích, thiếu mặt sau", () => {
  const r = parseImport("# chú thích\n函数 | hánshù: hàm số | toán\n\n导数\tdǎoshù: đạo hàm\nthiếu mặt sau |\n$\\sin^2x+\\cos^2x$ | $1$");
  assert.deepEqual(r, [
    { front: "函数", back: "hánshù: hàm số", note: "toán" },
    { front: "导数", back: "dǎoshù: đạo hàm", note: null },
    { front: "$\\sin^2x+\\cos^2x$", back: "$1$", note: null },
  ]);
});

test("frontKey so trùng bỏ dấu cách và hoa thường; khóa bộ thẻ không trùng", () => {
  assert.equal(frontKey(" Gia Tốc "), frontKey("gia tốc"));
  assert.equal(new Set(DECKS.map((d) => d.key)).size, DECKS.length);
});
