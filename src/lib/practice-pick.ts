/**
 * Chọn câu cho buổi luyện tập (logic thuần, có test ở practice-pick.test.ts):
 * - Ưu tiên câu học viên chưa làm đúng gần đây; chỉ lấy lại câu cũ khi hết câu mới.
 * - Một môn: chia độ khó theo độ chính xác của học viên trên chính bể câu này (yếu → nhiều câu dễ, vững → nhiều câu khó),
 *   xếp từ dễ đến khó. Nhiều môn: chia đều theo môn (vòng tròn).
 */

export type Cand = { id: string; subject: string; difficulty?: string | null };
export type Mix = { easy: number; medium: number; hard: number };
type Level = keyof Mix;
const LEVELS: Level[] = ["easy", "medium", "hard"];

/** Số câu đã làm tối thiểu trên bể này để tin độ chính xác; ít hơn thì dùng tỉ lệ mặc định. */
export const MIN_ANSWERED = 5;

/** Tỉ lệ dễ / trung bình / khó (%) theo độ chính xác trên chuyên đề; null = chưa đủ dữ liệu. */
export function mixFor(pct: number | null): Mix {
  if (pct === null) return { easy: 30, medium: 50, hard: 20 };
  if (pct < 60) return { easy: 50, medium: 40, hard: 10 };
  if (pct < 80) return { easy: 30, medium: 50, hard: 20 };
  return { easy: 15, medium: 45, hard: 40 };
}

/** Độ chính xác (%) của học viên trên bể câu, từ lịch sử: answered = câu đã trả lời, wrong = câu đã sai. */
export function poolAccuracy(poolIds: Iterable<string>, answered: Set<string>, wrong: Set<string>): number | null {
  let n = 0, ok = 0;
  for (const id of poolIds) if (answered.has(id)) { n++; if (!wrong.has(id)) ok++; }
  return n < MIN_ANSWERED ? null : Math.round((ok / n) * 100);
}

/** Chia `count` câu theo tỉ lệ, phần dư theo phương pháp phần dư lớn nhất (tổng luôn đúng bằng count). */
export function quotas(mix: Mix, count: number): Record<Level, number> {
  const total = LEVELS.reduce((a, l) => a + mix[l], 0) || 1;
  const raw = LEVELS.map((l) => ({ l, v: (mix[l] / total) * count }));
  const out = Object.fromEntries(raw.map((r) => [r.l, Math.floor(r.v)])) as Record<Level, number>;
  let left = count - LEVELS.reduce((a, l) => a + out[l], 0);
  for (const r of [...raw].sort((a, b) => (b.v % 1) - (a.v % 1))) { if (left-- <= 0) break; out[r.l]++; }
  return out;
}

function shuffle<T>(a: T[], rand: () => number): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

const levelOf = (c: Cand): Level => (c.difficulty === "easy" || c.difficulty === "hard" ? c.difficulty : "medium");

export function pickPractice(pool: Cand[], opts: { count: number; seen?: Set<string>; mix?: Mix | null; rand?: () => number }): string[] {
  const rand = opts.rand ?? Math.random;
  const seen = opts.seen ?? new Set<string>();
  const mixed = shuffle(pool, rand);
  // câu mới trước, câu đã làm đúng gần đây sau
  const ordered = [...mixed.filter((c) => !seen.has(c.id)), ...mixed.filter((c) => seen.has(c.id))];
  const subjects = new Set(pool.map((c) => c.subject));

  if (subjects.size > 1 || !opts.mix) {
    // vòng tròn theo môn để bài cân bằng; thứ tự trong mỗi môn giữ "mới trước"
    const by = new Map<string, Cand[]>();
    for (const c of ordered) (by.get(c.subject) ?? by.set(c.subject, []).get(c.subject)!).push(c);
    const out: string[] = [];
    while (out.length < opts.count && [...by.values()].some((l) => l.length)) {
      for (const l of by.values()) { const c = l.shift(); if (c && out.length < opts.count) out.push(c.id); }
    }
    return out;
  }

  const want = quotas(opts.mix, opts.count);
  const taken = new Set<string>();
  const out: Cand[] = [];
  const take = (pred: (c: Cand) => boolean, max: number) => {
    for (const c of ordered) { if (max <= 0 || out.length >= opts.count) break; if (!taken.has(c.id) && pred(c)) { taken.add(c.id); out.push(c); max--; } }
  };
  // 1) câu mới đúng độ khó; 2) câu mới bất kỳ độ khó bù chỗ thiếu; 3) câu cũ đúng độ khó; 4) câu cũ bất kỳ
  for (const l of LEVELS) take((c) => !seen.has(c.id) && levelOf(c) === l, want[l]);
  take((c) => !seen.has(c.id), opts.count);
  for (const l of LEVELS) take((c) => levelOf(c) === l, want[l] - out.filter((c) => levelOf(c) === l).length);
  take(() => true, opts.count);
  const rank = { easy: 0, medium: 1, hard: 2 };
  return out.sort((a, b) => rank[levelOf(a)] - rank[levelOf(b)]).map((c) => c.id);
}
