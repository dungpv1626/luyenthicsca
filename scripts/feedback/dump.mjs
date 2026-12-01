// Chạy trong tiến trình con (môi trường không có khóa): đọc {key, seeds} từ stdin, in JSON {seed: biến thể | null}.
// null = khuôn trả null hoặc biến thể không hợp lệ (validateVariant). Dùng để so sánh trước/sau khi sửa khuôn.
import { TEMPLATES, mkRng, validateVariant } from "../../src/lib/templates/index.ts";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const { key, seeds } = JSON.parse(raw);
const t = TEMPLATES.find((x) => x.key === key);
if (!t) { console.error("Không có khuôn " + key); process.exit(2); }
const out = {};
for (const s of seeds) {
  let v = null;
  try { v = t.build(mkRng(s)); } catch { v = null; }
  out[s] = v && !validateVariant(v) ? v : null;
}
process.stdout.write(JSON.stringify(out));
