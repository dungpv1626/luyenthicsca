"use server";
import { anthropic, keyHint } from "@/lib/anthropic-client";
import { getMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { todayVN } from "@/lib/plan";
import { getAccess } from "@/lib/entitlement";
import { planDef } from "@/lib/plans";
import { isTutorMode, type TutorMode } from "@/lib/tutor-persona";
import { tutorModeOf } from "@/lib/tutor-context";
import { logTutorSpend, prepareAsk, refundTurn, type ChatMsg, type Reaction } from "@/lib/tutor-run";

export type { ChatMsg };


/** Số lượt hỏi hôm nay và chế độ Ngưu AI đang chọn, để hiện trước khi học viên hỏi. */
export async function tutorStatus(): Promise<{ used: number; limit: number; left: number; plan: string; mode: TutorMode; consented: boolean; modeReady: boolean } | null> {
  const me = await getMe();
  if (!me) return null;
  const [{ data: u }, a, m] = await Promise.all([adminDb().from("tutor_usage").select("count").eq("user_id", me.id).eq("day", todayVN()).maybeSingle(), getAccess(me.id), tutorModeOf(me.id)]);
  const used = u?.count ?? 0;
  return { used, limit: a.tutorPerDay, left: Math.max(0, a.tutorPerDay - used), plan: planDef(a.plan).name, mode: m.mode, consented: !!m.consentAt, modeReady: m.ready };
}

/**
 * Đổi chế độ Ngưu AI. Bật "Bố Đời" lần đầu phải gửi kèm consent = true (học viên đã tích ô "Tôi đã hiểu");
 * thời điểm đồng ý được lưu làm bằng chứng (migration 0025).
 */
export async function setTutorMode(mode: TutorMode, consent = false): Promise<{ ok?: true; error?: string }> {
  const me = await getMe();
  if (!me) return { error: "Vui lòng đăng nhập." };
  if (!isTutorMode(mode)) return { error: "Chế độ không hợp lệ." };
  const cur = await tutorModeOf(me.id);
  if (!cur.ready) return { error: "Chế độ cợt nhả chưa sẵn sàng (quản trị cần chạy migration 0025)." };
  if (mode === "roast" && !cur.consentAt && !consent) return { error: "Hãy tích ô xác nhận đã hiểu trước khi bật chế độ cợt nhả." };
  const patch: Record<string, string> = { tutor_mode: mode };
  if (mode === "roast" && !cur.consentAt) patch.roast_consent_at = new Date().toISOString();
  const { error } = await adminDb().from("profiles").update(patch).eq("id", me.id);
  return error ? { error: "Chưa lưu được chế độ, thử lại sau." } : { ok: true };
}

/** Gia sư AI (trả lời một lần; khung chat dùng bản trả lời chảy /api/tutor, cùng phần chuẩn bị trong lib/tutor-run.ts). */
export async function askTutor(messages: ChatMsg[], ctx?: { attemptId: string; questionId: string }): Promise<{ reply?: string; error?: string; left?: number; limit?: number; mode?: TutorMode; calmed?: boolean; reaction?: Reaction }> {
  const me = await getMe();
  if (!me) return { error: "Vui lòng đăng nhập để hỏi gia sư AI." };
  const p = await prepareAsk(me.id, messages, ctx);
  if (!p.ok) return { error: p.error, left: p.left, limit: p.limit };
  try {
    const res = await anthropic().messages.create({ model: p.model, max_tokens: p.maxTokens, system: p.system, messages: p.messages });
    const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim();
    await logTutorSpend(p.model, p.mode, res.usage?.input_tokens ?? 0, res.usage?.output_tokens ?? 0);
    return { reply: reply || "Xin lỗi, mình chưa trả lời được. Bạn thử diễn đạt lại nhé.", left: p.left, limit: p.limit, mode: p.mode, calmed: p.care, reaction: p.reaction() };
  } catch (e) {
    console.error("tutor failed:", e, String(e).includes("401") ? `khóa: ${keyHint()}` : "");
    await refundTurn(me.id);
    return { error: "Gia sư AI đang bận, vui lòng thử lại sau ít phút." };
  }
}
