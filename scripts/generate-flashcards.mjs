#!/usr/bin/env node
// AI soạn NHÁP thẻ ghi nhớ (bảng flashcards, migration 0028) → mục "Chờ duyệt" ở /admin/the-ghi-nho.
// KHÔNG BAO GIỜ tự duyệt: giáo viên kiểm tra pinyin, nghĩa, công thức rồi mới bấm Duyệt.
//
// Cần NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY trong .env.local:
//   node --env-file=.env.local scripts/generate-flashcards.mjs --deck zh_sci --count 60 --dry   # chỉ in thử, không ghi
//   node --env-file=.env.local scripts/generate-flashcards.mjs --deck math_formula --count 80 --budget-usd 2
//   node --env-file=.env.local scripts/generate-flashcards.mjs --all --count 60                 # mọi bộ, mỗi bộ 60 thẻ
// Ghi chi phí vào ai_spend; dừng khi vượt --budget-usd hoặc trần tổng AI_TOTAL_CAP_USD (mặc định $75, như generate-questions).
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { DECKS, frontKey } from "../src/lib/flashcards.ts";
import { MODULES } from "../src/lib/syllabus.ts";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : (process.argv[i + 1]?.startsWith("--") || process.argv[i + 1] === undefined ? true : process.argv[i + 1]); };
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const DRY = !!arg("dry", false);
const COUNT = Number(arg("count", 40));
const PER_CALL = 20;
const BATCH = `f-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}-${Math.random().toString(36).slice(2, 6)}`;
const PRICE_IN = Number(process.env.PRICE_IN ?? 2), PRICE_OUT = Number(process.env.PRICE_OUT ?? 10);
const BUDGET = Number(arg("budget-usd", Infinity)), TOTAL_CAP = Number(process.env.AI_TOTAL_CAP_USD ?? 75);

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const claude = new Anthropic();
const usage = { in: 0, out: 0, calls: 0 };
const spent = () => (usage.in * PRICE_IN + usage.out * PRICE_OUT) / 1e6;

/** Chủ đề con của từng bộ: tiếng Trung theo lĩnh vực, Toán/Lý/Hóa theo mô-đun đề cương CSCA. */
const THEMES = {
  zh_sci: ["Toán học: số, phép tính, hàm số, phương trình, hình học", "Toán học: xác suất, thống kê, giải tích", "Vật lý: cơ học, lực, chuyển động, năng lượng", "Vật lý: điện, từ, sóng, quang, nhiệt", "Hóa học: nguyên tố, chất, phản ứng, dung dịch", "Sinh học và khoa học sự sống", "Máy tính, kỹ thuật, công nghệ", "Đơn vị đo lường, thí nghiệm, động từ học thuật (测量, 观察, 证明…)"],
  zh_hum: ["Văn học và ngôn ngữ", "Lịch sử", "Triết học và tư tưởng", "Pháp luật", "Kinh tế và quản lý", "Giáo dục và xã hội", "Nghệ thuật và văn hóa", "Động từ, liên từ học thuật trong văn bản xã hội"],
  math_formula: MODULES.math.map((m) => `${m.name}: ${m.scope}`),
  physics_formula: MODULES.physics.map((m) => `${m.name}: ${m.scope}`),
  chem_formula: MODULES.chemistry.map((m) => `${m.name}: ${m.scope}`),
};

const FORMAT = {
  chinese: `MẶT TRƯỚC (front): CHỈ từ/cụm từ tiếng Trung giản thể (1–6 chữ Hán), không pinyin, không dịch.
MẶT SAU (back): "pinyin có dấu thanh: nghĩa tiếng Việt" (vd "hánshù: hàm số"). Pinyin đúng chuẩn, tách âm tiết theo từ.
GHI CHÚ (note): MỘT câu ví dụ ngắn tiếng Trung học thuật có dùng từ đó, kèm pinyin và dịch tiếng Việt, dạng "例句 · pinyin · nghĩa".
Chọn từ thường gặp trong đề đọc hiểu CSCA và giáo trình đại học Trung Quốc, ưu tiên từ dễ nhầm; không chọn từ quá cơ bản (我, 是, 好…).`,
  formula: `MẶT TRƯỚC (front): câu hỏi ngắn bằng tiếng Việt về MỘT công thức/định luật/phản ứng (vd "Đạo hàm của $\\sin x$?", "Công thức tính động năng?", "Sản phẩm khi cho $\\mathrm{Fe}$ tác dụng với $\\mathrm{HCl}$?").
MẶT SAU (back): đáp án gọn: công thức LaTeX trong $...$ kèm giải thích ký hiệu, điều kiện áp dụng, đơn vị SI (nếu có). Phản ứng hóa học phải cân bằng.
GHI CHÚ (note): mẹo nhớ hoặc ví dụ áp dụng 1 dòng (tùy chọn, có thể để trống).
Công thức viết LaTeX trong $...$ (một dấu $, không dùng $$). KHÔNG dùng lệnh "\\," trong LaTeX; cần khoảng trắng thì dùng "\\ ".`,
};

const TOOL = {
  name: "submit_cards",
  description: "Nộp danh sách thẻ ghi nhớ.",
  input_schema: { type: "object", properties: { cards: { type: "array", items: { type: "object", properties: { front: { type: "string" }, back: { type: "string" }, note: { type: "string" } }, required: ["front", "back"] } } }, required: ["cards"] },
};

async function call(params, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await claude.messages.create({ model: MODEL, ...params });
      usage.calls++; usage.in += r.usage?.input_tokens ?? 0; usage.out += r.usage?.output_tokens ?? 0;
      return r;
    } catch (e) {
      if (i >= tries - 1 || ![408, 429, 500, 502, 503, 529].includes(e.status ?? 0)) throw e;
      await new Promise((res) => setTimeout(res, 2000 * 2 ** i));
    }
  }
}

async function genDeck(deck, limit) {
  const { data: existing, error } = await sb.from("flashcards").select("front, position").eq("deck", deck.key).limit(5000);
  if (error) throw new Error(`Chưa có bảng flashcards? Chạy migration 0028 trước. (${error.message})`);
  const seen = new Set(existing.map((r) => frontKey(r.front)));
  let pos = Math.max(0, ...existing.map((r) => r.position ?? 0)) + 1;
  const themes = THEMES[deck.key];
  const out = [];
  for (let round = 0; out.length < COUNT && round < themes.length * 3; round++) {
    if (spent() >= limit) { console.log(`  dừng: chạm ngân sách $${limit.toFixed(2)}`); break; }
    const theme = themes[round % themes.length];
    const avoid = [...seen].slice(-300).join(", ");
    const r = await call({
      max_tokens: 6000,
      system: `Bạn là giáo viên luyện thi CSCA (kỳ thi đánh giá năng lực vào đại học Trung Quốc) cho học sinh Việt Nam, soạn thẻ ghi nhớ (flashcard) CHÍNH XÁC TUYỆT ĐỐI.
Bộ thẻ: ${deck.name}. ${deck.desc}
${deck.subject === "chinese" ? FORMAT.chinese : FORMAT.formula}
QUY TẮC: mỗi thẻ MỘT ý; không trùng nhau và không trùng các thẻ đã có; tự kiểm tra lại từng thẻ trước khi nộp, không chắc thì bỏ. Không nội dung chính trị, tôn giáo nhạy cảm. Chỉ nộp bằng công cụ submit_cards.`,
      tools: [TOOL], tool_choice: { type: "tool", name: "submit_cards" },
      messages: [{ role: "user", content: `Soạn ${Math.min(PER_CALL, COUNT - out.length)} thẻ mới cho chủ đề: ${theme}.\nĐÃ CÓ (không lặp lại): ${avoid || "(chưa có)"}` }],
    });
    const cards = r.content.find((c) => c.type === "tool_use")?.input?.cards ?? [];
    let added = 0;
    for (const c of cards) {
      const front = String(c.front ?? "").trim().slice(0, 500), back = String(c.back ?? "").trim().slice(0, 1000);
      if (!front || !back || /\\,/.test(front + back) || seen.has(frontKey(front))) continue;
      seen.add(frontKey(front));
      out.push({ deck: deck.key, subject: deck.subject, front, back, note: String(c.note ?? "").trim().slice(0, 500) || null, status: "draft", origin: "ai", batch_id: BATCH, position: pos++ });
      added++;
      if (out.length >= COUNT) break;
    }
    console.log(`  ${theme.slice(0, 50).padEnd(50)} +${added} (tổng ${out.length}) · ≈ $${spent().toFixed(3)}`);
  }
  if (DRY) { for (const c of out.slice(0, 8)) console.log(`    ${c.front}  →  ${c.back}${c.note ? `  [${c.note}]` : ""}`); return out.length; }
  for (let i = 0; i < out.length; i += 200) { const { error: e } = await sb.from("flashcards").insert(out.slice(i, i + 200)); if (e) throw new Error(e.message); }
  return out.length;
}

const rows = [];
for (let from = 0; ; from += 1000) { const { data, error } = await sb.from("ai_spend").select("usd").order("id").range(from, from + 999); if (error) throw new Error(error.message); rows.push(...data); if (data.length < 1000) break; }
const before = rows.reduce((s, r) => s + Number(r.usd ?? 0), 0);
const LIMIT = Math.min(BUDGET, TOTAL_CAP - before);
console.log(`Sổ chi tiêu: đã chi ≈ $${before.toFixed(2)} / trần $${TOTAL_CAP}; ngân sách lần này $${Math.max(0, LIMIT).toFixed(2)} · lô ${BATCH}${DRY ? " · CHẠY THỬ, không ghi" : ""}`);
if (LIMIT <= 0) process.exit(1);

const targets = arg("all", false) ? DECKS : DECKS.filter((d) => d.key === arg("deck", ""));
if (!targets.length) { console.log(`Chọn --deck ${DECKS.map((d) => d.key).join(" | ")} hoặc --all`); process.exit(1); }
try {
  for (const d of targets) { console.log(`\n${d.icon} ${d.name}`); const n = await genDeck(d, LIMIT); console.log(`  → ${DRY ? "sẽ thêm" : "đã thêm"} ${n} thẻ nháp`); }
} finally {
  if (!DRY && usage.calls) await sb.from("ai_spend").insert({ label: `Thẻ ghi nhớ ${BATCH}`, tokens_in: usage.in, tokens_out: usage.out, usd: Number(spent().toFixed(4)) });
  console.log(`\nChi phí lần này ≈ $${spent().toFixed(3)} (${usage.calls} lần gọi).`);
}
