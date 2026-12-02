import { getMe } from "@/lib/auth";
import { speakForUser, type Engine } from "@/lib/tts";

/**
 * Giọng đọc Ngưu AI: POST { text, mode } → audio/mpeg. Route riêng (không phải Server Action) để các đoạn tạo song song
 * và không chặn câu hỏi tiếp theo (Server Action chạy lần lượt trên một trang). Chỉ học viên đã đăng nhập.
 */
export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return Response.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  let body: { text?: unknown; mode?: unknown; engine?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 }); }
  const engine: Engine = body.engine === "gemini" || body.engine === "neural2" ? body.engine : "auto";
  const r = await speakForUser(me.id, String(body.text ?? ""), String(body.mode ?? "serious"), engine);
  if (!r.audio) return Response.json({ error: r.error ?? "Chưa đọc được." }, { status: r.status ?? 500 });
  return new Response(r.audio as BodyInit, { headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=86400", "x-tts-engine": r.engine ?? "gemini" } });
}
