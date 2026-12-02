import { anthropic, keyHint } from "@/lib/anthropic-client";
import { getMe } from "@/lib/auth";
import { logTutorSpend, prepareAsk, refundTurn, type ChatMsg } from "@/lib/tutor-run";

/**
 * Ngưu AI trả lời CHẢY: chữ gửi về ngay khi Claude viết (học viên thấy chữ sau 1–2 giây thay vì chờ 10–15 giây),
 * giọng đọc bắt đầu từ câu đầu tiên. Route riêng (không phải Server Action) để trả về luồng dữ liệu.
 * Định dạng: các đoạn chữ nối tiếp, cuối cùng là ký tự \u0000 + JSON { left, limit, mode, calmed, reaction } hoặc { error }.
 * Lỗi trước khi bắt đầu (hết lượt, chưa đăng nhập…) trả JSON { error } với mã lỗi.
 */
export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return Response.json({ error: "Vui lòng đăng nhập để hỏi Ngưu AI." }, { status: 401 });
  let body: { messages?: ChatMsg[]; ctx?: { attemptId: string; questionId: string } | null; voice?: boolean };
  try { body = await req.json(); } catch { return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 }); }
  const p = await prepareAsk(me.id, body.messages ?? [], body.ctx ?? null, !!body.voice);
  if (!p.ok) return Response.json({ error: p.error, left: p.left, limit: p.limit }, { status: p.left === 0 ? 429 : 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      try {
        const s = anthropic().messages.stream({ model: p.model, max_tokens: p.maxTokens, system: p.system, messages: p.messages });
        for await (const ev of s) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; controller.enqueue(enc.encode(ev.delta.text)); }
        }
        const final = await s.finalMessage();
        await logTutorSpend(p.model, p.mode, final.usage?.input_tokens ?? 0, final.usage?.output_tokens ?? 0);
        if (!text.trim()) {
          // trả về rỗng (thường là mô hình từ chối giọng cà khịa với câu hỏi này): ghi lý do, hỏi lại một lần ở chế độ nghiêm túc
          console.warn("tutor empty reply:", final.stop_reason, JSON.stringify(final.content.map((c) => c.type)), p.mode);
          const s2 = anthropic().messages.stream({ model: p.model, max_tokens: p.maxTokens, system: p.fallbackSystem, messages: p.messages });
          for await (const ev of s2) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { text += ev.delta.text; controller.enqueue(enc.encode(ev.delta.text)); }
          }
          const f2 = await s2.finalMessage();
          await logTutorSpend(p.model, "serious", f2.usage?.input_tokens ?? 0, f2.usage?.output_tokens ?? 0);
          if (!text.trim()) console.warn("tutor empty reply again:", f2.stop_reason);
        }
        if (!text.trim()) {
          // vẫn rỗng: không tính lượt, báo hỏi cách khác (thay vì câu "xin lỗi" chung chung)
          await refundTurn(me.id);
          controller.enqueue(enc.encode("\u0000" + JSON.stringify({ error: "Ngưu AI chưa trả lời được câu này, bạn thử hỏi theo cách khác nhé (lượt này không bị tính).", left: p.left + 1, limit: p.limit })));
          return;
        }
        controller.enqueue(enc.encode("\u0000" + JSON.stringify({ left: p.left, limit: p.limit, mode: p.mode, calmed: p.care, reaction: p.reaction(), empty: !text.trim() })));
      } catch (e) {
        console.error("tutor stream failed:", e, String(e).includes("401") ? `khóa: ${keyHint()}` : "");
        if (!text.trim()) await refundTurn(me.id); // chưa trả lời được chữ nào thì trả lại lượt
        controller.enqueue(enc.encode("\u0000" + JSON.stringify({ error: text.trim() ? "Ngưu AI bị ngắt giữa chừng, bạn hỏi lại nhé." : "Ngưu AI đang bận, vui lòng thử lại sau ít phút.", left: text.trim() ? p.left : p.left + 1, limit: p.limit })));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
