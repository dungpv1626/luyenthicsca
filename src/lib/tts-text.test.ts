import { test } from "node:test";
import assert from "node:assert/strict";
import { speakable, speechChunks } from "./tts-text.ts";

test("speakable: bỏ Markdown, emoji; đọc công thức bằng chữ", () => {
  const s = speakable("## Lời giải\n**Bước 1:** $x^2 - 5x + 6 = 0$ 🔥\n- Δ = 1");
  assert.doesNotMatch(s, /[#*$🔥]/u);
  assert.match(s, /x bình phương/);
  assert.match(s, /đen ta/);
  assert.match(s, /bằng 0/);
});

test("speechChunks: tách đoạn tiếng Trung, chia câu dài", () => {
  const c = speechChunks("Từ 函数 nghĩa là hàm số. " + "rất dài ".repeat(60));
  assert.ok(c.some((x) => x.lang === "zh" && x.text === "函数"));
  assert.ok(c.every((x) => x.text.length <= 180));
  assert.equal(c[0].text, "Từ");
});

test("speechChunks: văn bản rỗng hoặc chỉ ký hiệu thì không đọc gì", () => {
  assert.deepEqual(speechChunks("**  ** 🔥"), []);
});
