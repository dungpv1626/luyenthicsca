import { getUserId } from "@/lib/auth";
import { speakForUser, type Engine } from "@/lib/tts";
import { tutorModeOf } from "@/lib/tutor-context";

/**
 * Giọng đọc Ngưu AI: POST { text, mode } → audio/mpeg. Route riêng (không phải Server Action) để các đoạn tạo song song
 * và không chặn câu hỏi tiếp theo (Server Action chạy lần lượt trên một trang). Chỉ học viên đã đăng nhập.
 */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return Response.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  let body: { text?: unknown; mode?: unknown; engine?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 }); }
  const engine: Engine = body.engine === "acted" || body.engine === "gemini" || body.engine === "neural2" || body.engine === "chirp" ? body.engine : "auto";
  // giọng theo chế độ LƯU Ở MÁY CHỦ (Bố Đời = giọng nam), không theo chế độ trình duyệt gửi lên (có lúc trình duyệt mất trạng thái → ra giọng nữ)
  const { mode } = await tutorModeOf(userId);
  const r = await speakForUser(userId, String(body.text ?? ""), mode, engine);
  if (!r.audio) return Response.json({ error: r.error ?? "Chưa đọc được." }, { status: r.status ?? 500 });
  return new Response(r.audio as BodyInit, { headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=86400", "x-tts-engine": r.engine ?? "gemini" } });
}
