"use client";
import type { ChatMsg, Reaction } from "@/lib/tutor-run";
import type { TutorMode } from "@/lib/tutor-persona";

export type TutorResult = { reply?: string; error?: string; left?: number; limit?: number; mode?: TutorMode; calmed?: boolean; reaction?: Reaction };

/**
 * Gọi /api/tutor và nhận chữ dần (onText nhận toàn bộ chữ đã có mỗi lần có thêm). Hết luồng: đọc phần JSON sau \u0000.
 * Quá 90 giây không xong thì dừng và báo lỗi.
 */
export async function streamTutor(messages: ChatMsg[], ctx: { attemptId: string; questionId: string } | undefined, voice: boolean, onText: (full: string) => void): Promise<TutorResult> {
  let res: Response;
  try {
    res = await fetch("/api/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages, ctx: ctx ?? null, voice }), signal: AbortSignal.timeout(90_000) });
  } catch {
    return { error: "Mất kết nối tới Ngưu AI, thử lại nhé." };
  }
  if (!res.ok || !res.body) {
    try { return (await res.json()) as TutorResult; } catch { return { error: "Ngưu AI đang bận, vui lòng thử lại." }; }
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const k = buf.indexOf("\u0000");
      onText(k < 0 ? buf : buf.slice(0, k));
    }
  } catch {
    return { reply: buf.split("\u0000")[0] || undefined, error: buf ? undefined : "Mất kết nối tới Ngưu AI, thử lại nhé." };
  }
  const k = buf.indexOf("\u0000");
  const text = (k < 0 ? buf : buf.slice(0, k)).trim();
  let meta: TutorResult & { empty?: boolean } = {};
  if (k >= 0) { try { meta = JSON.parse(buf.slice(k + 1)); } catch { /* bỏ qua */ } }
  return { ...meta, reply: text || (meta.error ? undefined : "Xin lỗi, mình chưa trả lời được. Bạn thử diễn đạt lại nhé.") };
}
