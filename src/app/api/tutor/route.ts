import { anthropic, keyHint } from "@/lib/anthropic-client";
import { getUserId } from "@/lib/auth";
import { logTutorSpend, prepareAsk, refundTurn, type ChatMsg } from "@/lib/tutor-run";

/**
 * Ngưu AI trả lời CHẢY: chữ gửi về ngay khi Claude viết (học viên thấy chữ sau 1–2 giây thay vì chờ 10–15 giây),
 * giọng đọc bắt đầu từ câu đầu tiên. Route riêng (không phải Server Action) để trả về luồng dữ liệu.
 * Định dạng: các đoạn chữ nối tiếp, cuối cùng là ký tự \u0000 + JSON { left, limit, mode, calmed, reaction, cut } hoặc { error }
 * (cut = bị cắt vì chạm giới hạn độ dài, câu cuối dở dang).
 * Phần JSON gửi NGAY khi Claude viết xong; ghi sổ chi phí làm sau đó (trình duyệt không phải chờ để đọc câu cuối).
 * Lỗi trước khi bắt đầu (hết lượt, chưa đăng nhập…) trả JSON { error } với mã lỗi.
 */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return Response.json({ error: "Vui lòng đăng nhập để hỏi Ngưu AI." }, { status: 401 });
  let body: { messages?: ChatMsg[]; ctx?: { attemptId: string; questionId: string } | null; voice?: boolean };
  try { body = await req.json(); } catch { return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 }); }
  const p = await prepareAsk(userId, body.messages ?? [], body.ctx ?? null, !!body.voice);
  if (!p.ok) return Response.json({ error: p.error, left: p.left, limit: p.limit }, { status: p.left === 0 ? 429 : 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      const logs: Promise<unknown>[] = [];
      const log = (mode: typeof p.mode, u?: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) => {
        // token đọc từ bộ nhớ đệm rẻ hơn nhiều; ghi sổ gộp vào token vào (ước tính, hơi cao hơn thực tế)
        const tin = (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0);
        logs.push(logTutorSpend(p.model, mode, tin, u?.output_tokens ?? 0).catch((e) => console.error("ghi chi phí Ngưu AI lỗi:", e)));
      };
      const run = async (system: typeof p.system) => {
        const s = anthropic().messages.stream({ model: p.model, max_tokens: p.maxTokens, system, messages: p.messages });
        for await (const ev of s) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; controller.enqueue(enc.encode(ev.delta.text)); }
        }
        return s.finalMessage();
      };
      let stop: string | null = null;
      try {
        const final = await run(p.system);
        stop = final.stop_reason;
        log(p.mode, final.usage);
        if (!text.trim()) {
          // trả về rỗng (thường là mô hình từ chối giọng cà khịa với câu hỏi này): ghi lý do, hỏi lại một lần ở chế độ nghiêm túc
          console.warn("tutor empty reply:", final.stop_reason, JSON.stringify(final.content.map((c) => c.type)), p.mode);
          const f2 = await run(p.fallbackSystem);
          log("serious", f2.usage);
          stop = f2.stop_reason;
          if (!text.trim()) console.warn("tutor empty reply again:", f2.stop_reason);
        }
        if (!text.trim()) {
          // vẫn rỗng: không tính lượt, báo hỏi cách khác (thay vì câu "xin lỗi" chung chung)
          await refundTurn(userId);
          controller.enqueue(enc.encode("\u0000" + JSON.stringify({ error: "Ngưu AI chưa trả lời được câu này, bạn thử hỏi theo cách khác nhé (lượt này không bị tính).", left: p.left + 1, limit: p.limit })));
          return;
        }
        controller.enqueue(enc.encode("\u0000" + JSON.stringify({ left: p.left, limit: p.limit, mode: p.mode, calmed: p.care, reaction: p.reaction(), cut: stop === "max_tokens" })));
      } catch (e) {
        console.error("tutor stream failed:", e, String(e).includes("401") ? `khóa: ${keyHint()}` : "");
        if (!text.trim()) await refundTurn(userId); // chưa trả lời được chữ nào thì trả lại lượt
        controller.enqueue(enc.encode("\u0000" + JSON.stringify({ error: text.trim() ? "Ngưu AI bị ngắt giữa chừng, bạn hỏi lại nhé." : "Ngưu AI đang bận, vui lòng thử lại sau ít phút.", left: text.trim() ? p.left : p.left + 1, limit: p.limit })));
      } finally {
        await Promise.all(logs); // ghi sổ xong mới đóng luồng (Worker có thể dừng ngay khi phản hồi kết thúc)
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
