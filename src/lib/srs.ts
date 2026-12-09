/**
 * Ôn tập ngắt quãng (spaced repetition) theo FSRS-5 (Free Spaced Repetition Scheduler, mã nguồn mở, cũng là thuật toán
 * tùy chọn của Anki từ bản 23.10). Logic thuần, có test ở srs.test.ts; phần đọc/ghi DB ở srs-data.ts.
 *
 * Mỗi câu hỏi học viên đã làm là một "thẻ" có:
 * - stability (S, ngày): độ bền trí nhớ; sau S ngày xác suất còn nhớ giảm còn 90%.
 * - difficulty (D, 1–10): độ khó của thẻ với học viên này.
 * Xác suất còn nhớ sau t ngày: R = (1 + FACTOR·t/S)^DECAY. Hẹn ôn lại khi R chạm tỷ lệ muốn nhớ (mặc định 90%).
 *
 * Khác Anki: học viên không tự chấm; mức nhớ suy ra từ đúng/sai và thời gian làm câu (rateAnswer).
 * Mỗi thẻ chỉ tính một lần mỗi ngày (giờ Việt Nam), nên không cần các bước học trong ngày của Anki.
 */

/** 1 = Quên, 2 = Khó, 3 = Được, 4 = Dễ (giống 4 nút của Anki). */
export type Rating = 1 | 2 | 3 | 4;
export type Card = { stability: number; difficulty: number; reps: number; lapses: number; lastReview: string | null; due: string };

/** Bộ tham số mặc định của FSRS-5 (huấn luyện trên dữ liệu ôn tập lớn, dùng khi chưa tối ưu riêng cho từng người). */
export const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621] as const;
const DECAY = -0.5, FACTOR = 19 / 81;
export const DEFAULT_RETENTION = 0.9;
export const MAX_INTERVAL = 90; // ôn thi theo kỳ (vài tháng): không hẹn xa hơn 90 ngày
const DAY = 86_400_000;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Xác suất còn nhớ sau `days` ngày với độ bền `s`. */
export const retrievability = (days: number, s: number) => Math.pow(1 + (FACTOR * Math.max(0, days)) / s, DECAY);

/** Số ngày tới lần ôn kế tiếp để xác suất nhớ còn đúng `retention` (làm tròn, tối thiểu 1, tối đa MAX_INTERVAL ngày). */
export function nextInterval(s: number, retention = DEFAULT_RETENTION): number {
  const days = (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return clamp(Math.round(days), 1, MAX_INTERVAL);
}

const initD = (g: Rating) => W[4] - Math.exp(W[5] * (g - 1)) + 1;

function nextD(d: number, g: Rating): number {
  const delta = -W[6] * (g - 3);
  const damped = d + (delta * (10 - d)) / 9; // càng gần 10 càng khó tăng thêm
  return clamp(W[7] * initD(4) + (1 - W[7]) * damped, 1, 10); // kéo nhẹ về mức trung bình (tránh "Ease Hell" của SM-2)
}

function recallS(d: number, s: number, r: number, g: Rating): number {
  const hard = g === 2 ? W[15] : 1, easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}

function forgetS(d: number, s: number, r: number): number {
  const f = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return Math.min(f, s); // quên thì độ bền không tăng
}

/** Cập nhật thẻ sau một lượt ôn lúc `now`. `card` = null là thẻ mới (lần đầu làm câu này). */
export function review(card: Card | null, g: Rating, now: Date, retention = DEFAULT_RETENTION): Card {
  let s: number, d: number;
  if (!card || !card.lastReview) {
    s = W[g - 1];
    d = clamp(initD(g), 1, 10);
  } else {
    const days = Math.max(0, (now.getTime() - Date.parse(card.lastReview)) / DAY);
    const r = retrievability(days, card.stability);
    d = nextD(card.difficulty, g);
    s = g === 1 ? forgetS(card.difficulty, card.stability, r) : recallS(card.difficulty, card.stability, r, g);
  }
  s = clamp(s, 0.1, 36500);
  const interval = nextInterval(s, retention);
  return {
    stability: round(s), difficulty: round(d),
    reps: (card?.reps ?? 0) + 1, lapses: (card?.lapses ?? 0) + (g === 1 && card ? 1 : 0),
    lastReview: now.toISOString(), due: new Date(now.getTime() + interval * DAY).toISOString(),
  };
}

const round = (x: number) => Math.round(x * 10000) / 10000;

/**
 * Mức nhớ suy ra từ một câu trả lời: sai = Quên; đúng mà quá 1,5 lần thời gian chuẩn của câu = Khó;
 * đúng trong dưới nửa thời gian chuẩn = Dễ; còn lại = Được. Không có thời gian thì coi là Được.
 */
export function rateAnswer(correct: boolean, spentSec: number | null | undefined, estSec: number | null | undefined): Rating {
  if (!correct) return 1;
  const est = estSec && estSec > 0 ? estSec : 60;
  if (!spentSec || spentSec <= 0) return 3;
  if (spentSec > est * 1.5) return 2;
  if (spentSec < est * 0.5) return 4;
  return 3;
}

/** Ngày theo giờ Việt Nam (YYYY-MM-DD) của một thời điểm. */
export const dayVN = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(d));

/** Đã ôn thẻ này trong cùng ngày (giờ Việt Nam) chưa: mỗi thẻ chỉ tính một lần mỗi ngày để lịch không bị lệch khi làm lại liên tục. */
export const reviewedToday = (card: Card | null, now: Date) => !!card?.lastReview && dayVN(card.lastReview) === dayVN(now);

/** Chuỗi ngày ôn liên tục tính tới hôm nay (hoặc hôm qua, nếu hôm nay chưa ôn) từ danh sách ngày có ôn (YYYY-MM-DD). */
export function streak(days: Iterable<string>, now: Date): number {
  const set = new Set(days);
  let cur = new Date(`${dayVN(now)}T12:00:00+07:00`);
  if (!set.has(dayVN(cur))) cur = new Date(cur.getTime() - DAY);
  let n = 0;
  while (set.has(dayVN(cur))) { n++; cur = new Date(cur.getTime() - DAY); }
  return n;
}

/** Số thẻ đến hạn theo từng ngày trong `days` ngày tới (ngày 0 = hôm nay, gồm cả thẻ quá hạn). */
export function forecast(dues: string[], now: Date, days = 7): number[] {
  const out = Array<number>(days).fill(0);
  const start = Date.parse(`${dayVN(now)}T00:00:00+07:00`);
  for (const d of dues) {
    const i = Math.floor((Date.parse(d) - start) / DAY);
    if (i < days) out[Math.max(0, i)]++;
  }
  return out;
}
