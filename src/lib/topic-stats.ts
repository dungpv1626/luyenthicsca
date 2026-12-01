import { adminDb } from "@/lib/supabase/admin";
import { classify, zhTrackOf, type ZhTrack } from "@/lib/syllabus";

export type TopicStats = {
  /** môn → khóa chuyên đề → số câu đang công bố */
  byTopic: Record<string, Record<string, number>>;
  /** môn → khóa mô-đun → số câu đang công bố (trong phạm vi đề cương) */
  byModule: Record<string, Record<string, number>>;
  /** môn → số câu thuộc mô-đun nhưng chưa gán chuyên đề */
  unassigned: Record<string, number>;
  /** môn → số câu ngoài phần liệt kê của đề cương (chỉ luyện thêm) */
  out: Record<string, number>;
  /** Tiếng Trung: khối → số câu (tổng) và khối → khóa dạng câu → số câu */
  zhTrack: Record<ZhTrack, number>;
  zhByTopic: Record<ZhTrack, Record<string, number>>;
  /** môn → danh sách chủ đề (tên gốc trong ngân hàng câu hỏi), đã sắp xếp */
  rawTopics: Record<string, string[]>;
};

/** Giữ kết quả trong bộ nhớ của Worker một lúc: số câu đổi chậm, còn đếm lại mỗi lượt xem tốn CPU (lỗi 1102). */
const TTL_MS = 5 * 60 * 1000;
let cache: { at: number; value: Promise<TopicStats> } | null = null;

export function topicStats(): Promise<TopicStats> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = compute();
  cache = { at: Date.now(), value };
  value.catch(() => { if (cache?.value === value) cache = null; });
  return value;
}

/** Đếm câu đang công bố theo chuyên đề. Đọc theo từng trang 1000 dòng (giới hạn của API) song song,
 *  gộp theo (môn, chủ đề, chủ đề con) rồi mới phân loại: số tổ hợp nhỏ hơn số câu rất nhiều. */
async function compute(): Promise<TopicStats> {
  const db = adminDb();
  const { count } = await db.from("questions").select("*", { count: "exact", head: true }).eq("status", "approved");
  const pages = Math.max(1, Math.ceil((count ?? 0) / 1000));
  const parts = await Promise.all(Array.from({ length: pages }, (_, i) => db.from("questions").select("subject, topic, subtopic").eq("status", "approved").order("id").range(i * 1000, i * 1000 + 999)));
  const groups = new Map<string, { subject: string; topic: string; subtopic: string | null; n: number }>();
  for (const { data, error } of parts) {
    if (error) throw error;
    for (const r of data ?? []) {
      const k = `${r.subject}\u0001${r.topic}\u0001${r.subtopic ?? ""}`;
      const g = groups.get(k);
      if (g) g.n++; else groups.set(k, { subject: r.subject, topic: r.topic, subtopic: r.subtopic, n: 1 });
    }
  }
  const s: TopicStats = { byTopic: {}, byModule: {}, unassigned: {}, out: {}, zhTrack: { science: 0, humanities: 0 }, zhByTopic: { science: {}, humanities: {} }, rawTopics: {} };
  const add = (m: Record<string, number>, k: string, n: number) => { m[k] = (m[k] ?? 0) + n; };
  const raw: Record<string, Set<string>> = {};
  for (const r of groups.values()) {
    const n = r.n, c = classify(r);
    (raw[r.subject] ??= new Set()).add(r.topic);
    if (r.subject === "chinese") { const tr = zhTrackOf(r.subtopic); s.zhTrack[tr] += n; if (c.topic) add(s.zhByTopic[tr], c.topic, n); }
    if (c.module === "out") { add(s.out, r.subject, n); continue; }
    if (c.module) add((s.byModule[r.subject] ??= {}), c.module, n);
    if (c.topic) add((s.byTopic[r.subject] ??= {}), c.topic, n);
    else if (c.module) add(s.unassigned, r.subject, n);
  }
  for (const [k, v] of Object.entries(raw)) s.rawTopics[k] = [...v].sort((a, b) => a.localeCompare(b, "vi"));
  return s;
}
