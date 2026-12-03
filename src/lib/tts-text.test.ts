import { test } from "node:test";
import assert from "node:assert/strict";
import { dropUnfinished, nextChunk, sassySsml, speakable, speechChunks, speechSegments, speechSentences, stripAudioTags, ttsPlan } from "./tts-text.ts";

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

test("speechSentences: chưa xong thì bỏ câu cuối đang viết; xuống dòng là hết câu", () => {
  assert.deepEqual(speechSentences("[scoffs] Hả? Câu này mà cũng hỏi. Đạo hàm", false), ["[scoffs] Hả?", "Câu này mà cũng hỏi."]);
  assert.deepEqual(speechSentences("Các bước:\n- Tính delta\n- Kết luận", true), ["Các bước:", "Tính delta.", "Kết luận."]);
  assert.ok(speechSentences("dài ".repeat(200), true, 300).every((s) => s.length <= 300));
});

test("nextChunk: đoạn đầu cắt ngay; sau đó gom đủ min, chạm max hoặc khi máy đọc rảnh", () => {
  const s = ["Hả?", "Câu này dễ mà.", "Bước một tính delta.", "Bước hai kết luận."];
  const o = { first: false, hungry: false, done: false, min: 100, max: 40 };
  assert.deepEqual(nextChunk(s, 0, { ...o, first: true }), { text: "Hả? Câu này dễ mà. Bước một tính delta.", to: 3 });
  assert.equal(nextChunk(s, 3, { ...o, max: 300 }), null, "chưa đủ min, chờ thêm chữ");
  assert.deepEqual(nextChunk(s, 3, { ...o, max: 300, hungry: true }), { text: "Bước hai kết luận.", to: 4 });
  assert.deepEqual(nextChunk(s, 2, { ...o, max: 300, done: true }), { text: "Bước một tính delta. Bước hai kết luận.", to: 4 });
  assert.deepEqual(nextChunk(s, 1, o), { text: "Câu này dễ mà. Bước một tính delta.", to: 3 }, "chạm max thì cắt");
  assert.equal(nextChunk(s, 4, { ...o, done: true }), null);
  assert.deepEqual(nextChunk(s, 0, { ...o, max: 300, first: true, firstMax: 20 }), { text: "Hả? Câu này dễ mà.", to: 2 }, "đoạn đầu ngắn cho giọng Diễn");
});

test("dropUnfinished: bỏ câu cuối bị cắt giữa chữ", () => {
  assert.equal(dropUnfinished("Đạo hàm là 2x. Giờ tự làm bài tiếp đi, sai là tao cho chăn b"), "Đạo hàm là 2x.");
  assert.equal(dropUnfinished("Xong rồi. Hiểu chưa?"), "Xong rồi. Hiểu chưa?");
  assert.equal(dropUnfinished("Chưa có câu nào trọn"), "Chưa có câu nào trọn");
});

test("sassySsml: thán từ tách nhịp, câu hỏi/cảm thán lên giọng, thoát ký tự XML", () => {
  const s = sassySsml("Ơ kìa, mày hỏi câu này à? Sai rồi… x < 3 & y.");
  assert.match(s, /^<speak>/);
  assert.match(s, /<prosody pitch="\+3st" rate="105%">Ơ kìa,<\/prosody><break time="280ms"\/>/);
  assert.match(s, /<prosody pitch="\+2st" rate="112%">mày hỏi câu này à\?<\/prosody>/);
  assert.match(s, /x &lt; 3 &amp; y/);
  assert.match(s, /<break time="380ms"\/>/);
});
