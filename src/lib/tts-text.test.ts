import { test } from "node:test";
import assert from "node:assert/strict";
import { sassySsml, speakable, speechChunks, speechSegments, stripAudioTags, ttsPlan } from "./tts-text.ts";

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

test("speechSegments: gộp đoạn cùng ngôn ngữ, cắt theo tổng ký tự", () => {
  const { segments, chars } = speechSegments("Câu một. Câu hai. Chữ 函数 là hàm số. " + "dài ".repeat(800), 300);
  assert.deepEqual(segments.map((s) => s.lang), ["vi", "zh", "vi"]);
  assert.ok(chars <= 300);
  assert.match(segments[0].text, /Câu một\. Câu hai\. Chữ/);
});

test("speakable: đọc dấu trừ, cộng, số âm, suy ra", () => {
  const s = speakable("x + 10 - 10 = 25 - 10 → x = 15; nghiệm -3; a - a = 0");
  assert.match(s, /x cộng 10 trừ 10 bằng 25 trừ 10/);
  assert.match(s, /suy ra x bằng 15/);
  assert.match(s, /âm 3/);
  assert.match(s, /a trừ a bằng 0/);
});

test("ký hiệu cảm xúc: ẩn khi hiển thị và khi đọc Neural2, giữ cho Gemini", () => {
  const t = "[sigh] Ơ kìa! [scoffs] Sai rồi.";
  assert.equal(stripAudioTags(t).trim(), "Ơ kìa! Sai rồi.");
  assert.doesNotMatch(speakable(t), /\[/);
  assert.match(speakable(t, true), /\[sigh\]/);
});

test("ttsPlan: đoạn đầu ngắn để có tiếng sớm, tổng không quá giới hạn", () => {
  const md = "Ơ kìa! Não mày đi du lịch à? " + "Bước giải tiếp theo rất dài nhé. ".repeat(80);
  const plan = ttsPlan(md, 1500);
  assert.ok(plan[0].length <= 150);
  assert.ok(plan[1].length <= 225, "đoạn 2 ngắn để kịp tạo");
  assert.ok(plan.length >= 3);
  assert.ok(plan.join(" ").length <= 1500 + plan.length);
});

test("sassySsml: thán từ tách nhịp, câu hỏi/cảm thán lên giọng, thoát ký tự XML", () => {
  const s = sassySsml("Ơ kìa, mày hỏi câu này à? Sai rồi… x < 3 & y.");
  assert.match(s, /^<speak>/);
  assert.match(s, /<prosody pitch="\+3st" rate="105%">Ơ kìa,<\/prosody><break time="280ms"\/>/);
  assert.match(s, /<prosody pitch="\+2st" rate="112%">mày hỏi câu này à\?<\/prosody>/);
  assert.match(s, /x &lt; 3 &amp; y/);
  assert.match(s, /<break time="380ms"\/>/);
});
