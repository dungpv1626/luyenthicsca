/**
 * Thẻ ghi nhớ (flashcard) kiểu Anki: logic thuần, có test ở flashcards.test.ts; đọc/ghi DB ở flashcard-data.ts.
 * Học viên tự chấm 4 nút (Quên / Khó / Được / Dễ) sau khi lật thẻ; lịch ôn dùng chung FSRS ở srs.ts.
 * Nội dung thẻ do AI soạn nháp (scripts/generate-flashcards.mjs) hoặc nhân viên nhập; chỉ thẻ đã duyệt mới hiện cho học viên.
 */
import { nextInterval, review, type Card, type Rating } from "./srs.ts";

export type Deck = { key: string; subject: "math" | "physics" | "chemistry" | "chinese"; name: string; icon: string; desc: string; frontHint: string };

/** Bộ thẻ cố định theo môn; thêm bộ mới chỉ cần thêm vào đây. */
export const DECKS: Deck[] = [
  { key: "zh_sci", subject: "chinese", name: "Từ vựng tiếng Trung khoa học", icon: "🀄", desc: "Thuật ngữ Toán, Lý, Hóa bằng tiếng Trung (理科中文): chữ Hán, pinyin, nghĩa.", frontHint: "Nhớ pinyin và nghĩa" },
  { key: "zh_hum", subject: "chinese", name: "Từ vựng tiếng Trung xã hội", icon: "📜", desc: "Thuật ngữ văn học, lịch sử, luật, kinh tế (文科中文).", frontHint: "Nhớ pinyin và nghĩa" },
  { key: "math_formula", subject: "math", name: "Công thức Toán", icon: "📐", desc: "Đạo hàm, lượng giác, cấp số, xác suất, hình học…", frontHint: "Nhớ công thức" },
  { key: "physics_formula", subject: "physics", name: "Công thức Vật lý", icon: "⚡", desc: "Cơ học, điện, sóng, quang, nhiệt…", frontHint: "Nhớ công thức và đơn vị" },
  { key: "chem_formula", subject: "chemistry", name: "Công thức và phản ứng Hóa học", icon: "🧪", desc: "Công thức tính, phản ứng quan trọng, tên chất.", frontHint: "Nhớ công thức hoặc sản phẩm" },
];
export const deckOf = (key: string) => DECKS.find((d) => d.key === key) ?? null;

/** Số thẻ MỚI tối đa mỗi ngày (mọi bộ cộng lại) và số thẻ tối đa mỗi buổi. */
export const NEW_PER_DAY = 20;
export const SESSION_MAX = 50;

export const RATINGS: { g: Rating; label: string; key: string; tone: string }[] = [
  { g: 1, label: "Quên", key: "1", tone: "danger" },
  { g: 2, label: "Khó", key: "2", tone: "warning" },
  { g: 3, label: "Được", key: "3", tone: "success" },
  { g: 4, label: "Dễ", key: "4", tone: "brand" },
];

/** Khoảng ôn (ngày) nếu bấm từng nút lúc `now`, để hiện dưới mỗi nút như Anki. */
export function previewIntervals(card: Card | null, now: Date, retention?: number): Record<Rating, number> {
  const out = {} as Record<Rating, number>;
  for (const g of [1, 2, 3, 4] as Rating[]) {
    const c = review(card, g, now, retention);
    out[g] = Math.round((Date.parse(c.due) - now.getTime()) / 86_400_000);
  }
  return out;
}

/** "1 ngày", "3 tuần", "2 tháng" cho nhãn dưới nút. */
export function fmtDays(d: number): string {
  if (d < 14) return `${d} ngày`;
  if (d < 60) return `${Math.round(d / 7)} tuần`;
  return `${Math.round(d / 30)} tháng`;
}

/**
 * Ghép buổi học: thẻ đến hạn trước (quá hạn lâu nhất trước), sau đó thẻ mới trong hạn mức còn lại của ngày,
 * xen kẽ để không dồn hết thẻ mới ra cuối. Tối đa `max` thẻ.
 */
export function buildSession<T>(due: T[], fresh: T[], newLeft: number, max = SESSION_MAX): T[] {
  const n = fresh.slice(0, Math.max(0, Math.min(newLeft, max)));
  const d = due.slice(0, max);
  const out: T[] = [];
  const step = n.length ? Math.max(1, Math.floor(d.length / n.length)) : Infinity;
  let i = 0, j = 0;
  while (out.length < max && (i < d.length || j < n.length)) {
    for (let k = 0; k < step && i < d.length && out.length < max; k++) out.push(d[i++]);
    if (j < n.length && out.length < max) out.push(n[j++]);
    if (i >= d.length) while (j < n.length && out.length < max) out.push(n[j++]);
  }
  return out;
}

/**
 * Nhập thẻ bằng văn bản (trang quản trị): mỗi dòng một thẻ, các phần cách nhau bằng dấu | hoặc Tab:
 * mặt trước | mặt sau | ghi chú (tùy chọn). Dòng trống, dòng bắt đầu bằng # và dòng thiếu mặt sau bị bỏ qua.
 */
export function parseImport(text: string): { front: string; back: string; note: string | null }[] {
  const out: { front: string; back: string; note: string | null }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(line.includes("\t") ? "\t" : "|").map((p) => p.trim());
    if (parts.length < 2 || !parts[0] || !parts[1]) continue;
    out.push({ front: parts[0].slice(0, 500), back: parts[1].slice(0, 1000), note: parts.slice(2).join(" | ").slice(0, 500) || null });
  }
  return out;
}

/** Khóa so trùng mặt trước (bỏ dấu cách, không phân biệt hoa thường). */
export const frontKey = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, "");

export { nextInterval };
