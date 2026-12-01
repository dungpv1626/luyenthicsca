// Sửa khuôn bằng AI (phần 2–3 của "Góp ý sửa khuôn"): tách / thay đúng một khối add({ key … }) trong file khuôn,
// kiểm tra mã do AI viết trước khi chạy, và tính việc cập nhật biến thể trong DB khi áp dụng / hoàn tác.
// Thuần logic (không DB, không fs) để kiểm thử được; dùng bởi scripts/feedback/*.mjs chạy trên GitHub Actions.
import { mkRng, type Variant } from "./templates/core.ts";

export const BLOCK_END = "\n} });";

/** Vị trí khối add({ key: "<key>", … } }); trong mã nguồn file khuôn (mỗi khối bắt đầu ở đầu dòng, kết thúc bằng dòng "} });"). */
export function findBlock(src: string, key: string): { start: number; end: number; text: string } | null {
  const head = `add({ key: ${JSON.stringify(key)},`;
  let start: number;
  if (src.startsWith(head)) start = 0;
  else { const at = src.indexOf("\n" + head); if (at < 0) return null; start = at + 1; }
  if (src.indexOf("\n" + head, start + head.length) >= 0) return null; // khóa trùng: không đoán
  const close = src.indexOf(BLOCK_END, start);
  if (close < 0) return null;
  const end = close + BLOCK_END.length;
  const text = src.slice(start, end);
  if (text.includes("\nadd({")) return null; // khối trước chưa đóng đúng mẫu
  return { start, end, text };
}

export function replaceBlock(src: string, key: string, block: string): string | null {
  const b = findBlock(src, key);
  return b ? src.slice(0, b.start) + block + src.slice(b.end) : null;
}

/** Phần mã của đoạn JS/TS: bỏ chú thích, làm rỗng nội dung chuỗi (giữ biểu thức trong ${…}) để kiểm tra từ khóa nguy hiểm mà không vướng chữ trong đề. */
export function codeOnly(s: string): string {
  let out = "", i = 0, last = "";
  const stack: number[] = []; // mỗi mức template literal đang mở: độ sâu ngoặc nhọn của ${…}
  let depth = 0;
  const regexOk = () => last === "" || "(,=:[!&|?{};+-*%<>~^".includes(last);
  const inTemplate = () => { // đọc phần chữ của template literal tới ` hoặc ${
    while (i < s.length) {
      const c = s[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "`") { i++; out += '``'; last = "`"; return; }
      if (c === "$" && s[i + 1] === "{") { i += 2; out += "`${"; stack.push(depth); depth++; last = "{"; return; }
      i++;
    }
  };
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = s.indexOf("*/", i + 2); i = e < 0 ? s.length : e + 2; out += " "; continue; }
    if (c === '"' || c === "'") {
      i++; while (i < s.length && s[i] !== c && s[i] !== "\n") i += s[i] === "\\" ? 2 : 1;
      i++; out += c + c; last = c; continue;
    }
    if (c === "`") { i++; inTemplate(); continue; }
    if (c === "/" && regexOk()) { // biểu thức chính quy
      i++; let cls = false;
      while (i < s.length && s[i] !== "\n") { const d = s[i]; if (d === "\\") { i += 2; continue; } if (d === "[") cls = true; else if (d === "]") cls = false; else if (d === "/" && !cls) break; i++; }
      i++; while (i < s.length && /[a-z]/i.test(s[i])) i++;
      out += "/re/"; last = "/"; continue;
    }
    if (c === "{") depth++;
    if (c === "}") {
      depth--;
      if (stack.length && depth === stack[stack.length - 1]) { stack.pop(); i++; out += "}"; inTemplate(); continue; }
    }
    out += c; i++;
    if (!/\s/.test(c)) last = c;
  }
  return out;
}

// Mã khuôn chỉ được tính toán thuần: không nạp module, không truy cập môi trường, mạng, hẹn giờ hay siêu dữ liệu đối tượng.
const FORBIDDEN = /\b(import|export|require|process|globalThis|global|window|self|eval|Function|fetch|XMLHttpRequest|WebSocket|Deno|Bun|setTimeout|setInterval|setImmediate|queueMicrotask|constructor|prototype|__proto__|Reflect|Proxy|Atomics|SharedArrayBuffer|WebAssembly|module|exports|await|async|arguments|with|debugger)\b/;

/** Kiểm tra khối AI trả về trước khi ghi vào file: đúng một khối, đúng khuôn, không dùng gì ngoài tính toán. null = hợp lệ. */
export function checkBlock(block: string, key: string, subject: string): string | null {
  if (block.length > 20000) return "Khối mã quá dài.";
  const head = `add({ key: ${JSON.stringify(key)}, subject: ${JSON.stringify(subject)},`;
  if (!block.startsWith(head)) return `Khối phải bắt đầu bằng: ${head}`;
  if (!block.endsWith("} });")) return "Khối phải kết thúc bằng dòng \"} });\".";
  if (block.slice(0, -5).includes(BLOCK_END) || block.includes("\nadd({")) return "Chỉ được trả về đúng một khối add({ … }).";
  const code = codeOnly(block);
  const bad = code.match(FORBIDDEN);
  if (bad) return `Không được dùng "${bad[1]}" trong khuôn (chỉ tính toán thuần).`;
  if (/[\w$)\]]\s*\[\s*["'`]/.test(code)) return "Không truy cập thuộc tính bằng chuỗi (obj[\"…\"]).";
  let d = 0;
  for (const c of code) { if (c === "{" || c === "(" || c === "[") d++; else if (c === "}" || c === ")" || c === "]") d--; if (d < 0) break; }
  if (d !== 0) return "Ngoặc không cân.";
  return null;
}

// ---------- biến thể trong DB ----------
const L = "ABCD";
/** Thứ tự đáp án hiển thị của một hạt giống (giống scripts/generate-from-templates.mjs): perm[vị trí] = chỉ số đáp án gốc (0 = đúng). */
export function answerPerm(seed: number): number[] {
  const a = [0, 1, 2, 3], r = mkRng(seed ^ 0x5bd1e995);
  for (let k = 3; k > 0; k--) { const j = r.int(0, k); [a[k], a[j]] = [a[j], a[k]]; }
  return a;
}

type Packed = { body: string; options: Record<string, string>; explanation: string };
export type QuestionFields = Packed & { correct_answer: string; translations: { en: Packed; zh: Packed } };

/** Biến thể → các cột của bảng questions (cùng cách sinh như lúc tạo ban đầu). Đáp án đúng chỉ phụ thuộc hạt giống. */
export function packVariant(v: Variant, seed: number): QuestionFields {
  const perm = answerPerm(seed);
  const pack = (l: "vi" | "en" | "zh"): Packed => ({ body: v[l].body, options: Object.fromEntries(perm.map((o, pos) => [L[pos], v[l].opts[o]])), explanation: v[l].steps });
  const vi = pack("vi");
  return { ...vi, correct_answer: L[perm.indexOf(0)], translations: { en: pack("en"), zh: pack("zh") } };
}

const canon = (x: unknown): string => JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
const pick = (p: { body?: unknown; options?: unknown; explanation?: unknown } | undefined) => ({ body: p?.body ?? null, options: p?.options ?? null, explanation: p?.explanation ?? null });
/** Nội dung câu trong DB còn đúng như máy sinh không (chưa ai sửa tay). */
export function sameContent(row: Partial<QuestionFields>, f: QuestionFields): boolean {
  const t = (row.translations ?? {}) as Partial<QuestionFields["translations"]>;
  return row.correct_answer === f.correct_answer && canon(pick(row)) === canon(pick(f)) && canon(pick(t.en)) === canon(pick(f.translations.en)) && canon(pick(t.zh)) === canon(pick(f.translations.zh));
}

export type QRow = Partial<QuestionFields> & { id: string; status: string; review_note: string | null; params: { seed?: unknown } | null };
export type Touched = { id: string; prev_status: string; prev_note: string | null };
export type RegenPlan = { update: (Touched & { fields: QuestionFields })[]; remove: Touched[]; manual: string[]; skipped: number };
export const REMOVED_NOTE = "Khuôn đã sửa theo góp ý: bộ tham số này không còn hợp lệ";
/** Câu bị gỡ vì cả khuôn bị loại: sửa khuôn xong thì đưa trở lại. Câu gỡ lẻ (giáo viên gỡ từng câu) giữ nguyên. */
const restorable = (r: QRow) => r.status !== "rejected" || (r.review_note ?? "").startsWith("Loại khuôn:");

/**
 * Áp dụng bản sửa khuôn lên các biến thể đã có: câu còn nguyên bản máy sinh (theo khuôn cũ) → sinh lại theo khuôn mới, cùng hạt giống;
 * khuôn mới không sinh được với hạt giống đó → gỡ; câu đã sửa tay hoặc không có hạt giống → giữ nguyên.
 * `before` / `after`: hạt giống → biến thể hợp lệ (null nếu khuôn trả null hoặc biến thể không hợp lệ).
 */
export function planRegen(rows: QRow[], before: Map<number, Variant | null>, after: Map<number, Variant | null>): RegenPlan {
  const plan: RegenPlan = { update: [], remove: [], manual: [], skipped: 0 };
  for (const r of rows) {
    if (!restorable(r)) { plan.skipped++; continue; }
    const seed = r.params?.seed;
    const old = typeof seed === "number" ? before.get(seed) : undefined;
    if (typeof seed !== "number" || !old || !sameContent(r, packVariant(old, seed))) { plan.manual.push(r.id); continue; }
    const t = { id: r.id, prev_status: r.status, prev_note: r.review_note };
    const nw = after.get(seed);
    if (nw) plan.update.push({ ...t, fields: packVariant(nw, seed) }); else plan.remove.push(t);
  }
  return plan;
}
