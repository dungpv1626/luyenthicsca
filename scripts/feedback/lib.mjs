// Phần dùng chung cho việc chạy nền "Góp ý sửa khuôn" (GitHub Actions: .github/workflows/template-feedback.yml).
// Mã khuôn do AI viết chỉ được chạy trong tiến trình con với môi trường tối thiểu (không có khóa bí mật).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { findBlock } from "../../src/lib/template-patch.ts";
import { historyEntry, nextStatus } from "../../src/lib/template-feedback.ts";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const TEMPLATE_FILES = ["math", "physics", "chemistry", "extra", "gaps"].map((f) => `src/lib/templates/${f}.ts`);
export const RUN_URL = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;
export { historyEntry };

export function db() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Môi trường cho tiến trình con chạy mã khuôn: không mang theo bất kỳ khóa nào. */
const SAFE_KEYS = ["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "APPDATA", "LOCALAPPDATA", "ComSpec", "PATHEXT"];
export const safeEnv = () => Object.fromEntries([...SAFE_KEYS.filter((k) => process.env[k]).map((k) => [k, process.env[k]]), ["CI", "1"], ["NODE_NO_WARNINGS", "1"]]);

export function run(cmd, args, { input, timeout = 600_000, env = safeEnv() } = {}) {
  const r = spawnSync(cmd, args, { env, input, encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024, shell: process.platform === "win32" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `\n${r.error.message}` : ""}`;
  return { ok: r.status === 0 && !r.error, out, stdout: r.stdout ?? "" };
}
const tail = (s, n = 3500) => (s.length > n ? "…" + s.slice(-n) : s);

/** Kiểm tra tự động sau khi sửa khuôn: test của khuôn + kiểm tra kiểu TypeScript. */
export function checks() {
  const t = run("node", ["--test", "src/lib/templates/templates.test.ts", "src/lib/template-patch.test.ts"], { timeout: 300_000 });
  if (!t.ok) return { ok: false, out: tail(t.out) };
  const c = run("npx", ["tsc", "--noEmit"], { timeout: 600_000 });
  if (!c.ok) return { ok: false, out: tail(c.out) };
  return { ok: true, out: "" };
}

/** Sinh biến thể của một khuôn với các hạt giống (trong tiến trình con, đọc mã khuôn đang có trên đĩa). null = không hợp lệ. */
export function dump(key, seeds) {
  const r = run("node", ["scripts/feedback/dump.mjs"], { input: JSON.stringify({ key, seeds: [...new Set(seeds)] }), timeout: 120_000 });
  if (!r.ok) throw new Error("Không sinh được biến thể: " + tail(r.out, 1500));
  const obj = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  return new Map(Object.entries(obj).map(([s, v]) => [Number(s), v]));
}

export function locate(key) {
  for (const file of TEMPLATE_FILES) {
    const src = readFileSync(file, "utf8"), b = findBlock(src, key);
    if (b) return { file, src, block: b.text };
  }
  return null;
}

export async function loadFeedback(sb, id) {
  const { data, error } = await sb.from("template_feedback").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** Chuyển trạng thái có điều kiện (chỉ khi trạng thái trong DB chưa đổi), kèm một dòng nhật ký. */
export async function move(sb, id, action, patch, kind, text) {
  const row = await loadFeedback(sb, id);
  const to = row && nextStatus(row.status, action);
  if (!to) { console.log(`Bỏ qua ${action}: trạng thái hiện tại ${row?.status}`); return false; }
  const { data, error } = await sb.from("template_feedback")
    .update({ ...patch, status: to, history: [...(row.history ?? []), historyEntry(kind, null, text)], updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", row.status).select("id");
  if (error) throw new Error(error.message);
  return !!data?.length;
}

export async function addNote(sb, id, kind, text) {
  const row = await loadFeedback(sb, id);
  if (!row) return;
  await sb.from("template_feedback").update({ history: [...(row.history ?? []), historyEntry(kind, null, text)], updated_at: new Date().toISOString() }).eq("id", id);
}

/** Toàn bộ câu hỏi đã sinh từ một khuôn. */
export async function variantsOf(sb, key) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("questions").select("id, status, review_note, params, body, options, correct_answer, explanation, translations").eq("template_key", key).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

/** Ghi chi phí gọi Claude vào sổ ai_spend (giá Claude Opus 5.5: $4 / $20 mỗi 1M token). */
export async function logSpend(sb, label, usage, model) {
  const tin = (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0), tout = usage?.output_tokens ?? 0;
  const opus = /opus-5-5/.test(model);
  await sb.from("ai_spend").insert({ label: label.slice(0, 200), tokens_in: tin, tokens_out: tout, usd: Number(((tin * 4 + tout * 20) / 1e6).toFixed(4)), estimated: !opus });
}
