"use client";
import type { ChatMsg, Reaction } from "@/lib/tutor-run";
import type { TutorMode } from "@/lib/tutor-persona";
import { dropUnfinished } from "@/lib/tts-text";

export type TutorResult = { reply?: string; error?: string; left?: number; limit?: number; mode?: TutorMode; calmed?: boolean; reaction?: Reaction; cut?: boolean };

/**
 * Gọi /api/tutor và nhận chữ dần (onText nhận toàn bộ chữ đã có mỗi lần có thêm). Hết luồng: đọc phần JSON sau \u0000.
 * Có phần JSON là trả kết quả ngay (không chờ đóng luồng). Quá 90 giây không xong thì dừng và báo lỗi.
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
  let buf = "", meta: (TutorResult & { empty?: boolean }) | null = null;
  // gộp cập nhật chữ (tối đa ~16 lần/giây): mỗi lần cập nhật là vẽ lại Markdown + công thức cả câu trả lời, gọi theo từng mẩu chữ gây giật
  let timer: ReturnType<typeof setTimeout> | null = null, last = 0;
  const textOf = () => { const k = buf.indexOf("\u0000"); return k < 0 ? buf : buf.slice(0, k); };
  const emit = () => { timer = null; last = Date.now(); onText(textOf()); };
  const soon = () => { const wait = 60 - (Date.now() - last); if (wait <= 0) emit(); else timer ??= setTimeout(emit, wait); };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const k = buf.indexOf("\u0000");
      if (k >= 0) {
        // có phần kết (JSON) là xong: không chờ máy chủ ghi sổ chi phí rồi đóng luồng, đọc nốt phần còn lại ở nền
        try { meta = JSON.parse(buf.slice(k + 1)); } catch { /* JSON chưa về đủ */ }
        if (meta) { void (async () => { try { while (!(await reader.read()).done); } catch { /* bỏ qua */ } })(); break; }
      }
      soon();
    }
  } catch {
    if (timer) clearTimeout(timer);
    const t = textOf();
    return { reply: t || undefined, error: t ? undefined : "Mất kết nối tới Ngưu AI, thử lại nhé." };
  }
  if (timer) clearTimeout(timer);
  const text = textOf().trim();
  if (!meta) { const k = buf.indexOf("\u0000"); if (k >= 0) { try { meta = JSON.parse(buf.slice(k + 1)); } catch { /* bỏ qua */ } } }
  const m = meta ?? {};
  // bị cắt vì chạm giới hạn độ dài: bỏ câu cuối dở dang (không hiện / không đọc nửa chữ)
  const reply = m.cut ? dropUnfinished(text) : text;
  return { ...m, reply: reply || (m.error ? undefined : "Xin lỗi, mình chưa trả lời được. Bạn thử diễn đạt lại nhé.") };
}
