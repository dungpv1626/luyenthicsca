"use server";
import { anthropic, keyHint } from "@/lib/anthropic-client";
import { getMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { todayVN } from "@/lib/plan";
import { getAccess } from "@/lib/entitlement";
import { planDef } from "@/lib/plans";
import { isTutorMode, needsCare, systemPrompt, type TutorMode } from "@/lib/tutor-persona";
import { tutorModeOf, tutorProfileText } from "@/lib/tutor-context";

export type ChatMsg = { role: "user" | "assistant"; content: string };


type Db = ReturnType<typeof adminDb>;

/** Hết lượt thì báo theo gói. */
const limitMsg = (limit: number, planName: string) => limit >= 100
  ? `Bạn đã dùng hết ${limit} lượt hỏi hôm nay. Hãy quay lại vào ngày mai.`
  : `Bạn đã dùng hết ${limit} lượt hỏi hôm nay (gói ${planName}). Nâng cấp ở trang Bảng giá để hỏi nhiều hơn, hoặc quay lại vào ngày mai.`;

/**
 * Giữ chỗ 1 lượt trước khi gọi AI, bằng cập nhật có điều kiện (count đúng bằng giá trị vừa đọc), để bấm nhiều lần
 * cùng lúc không vượt hạn mức. Trả về số lượt đã dùng trước lượt này, hoặc null nếu đã hết.
 */
async function reserveTurn(db: Db, userId: string, day: string, limit: number): Promise<number | null> {
  for (let i = 0; i < 4; i++) {
    const { data: u } = await db.from("tutor_usage").select("count").eq("user_id", userId).eq("day", day).maybeSingle();
    const used = u?.count ?? 0;
    if (used >= limit) return null;
    if (!u) { const { error } = await db.from("tutor_usage").insert({ user_id: userId, day, count: 1 }); if (!error) return 0; continue; }
    const { data } = await db.from("tutor_usage").update({ count: used + 1 }).eq("user_id", userId).eq("day", day).eq("count", used).select("count");
    if (data?.length) return used;
  }
  throw new Error("tutor_usage: tranh chấp cập nhật");
}

/** Trả lại lượt đã giữ khi gọi AI lỗi (học viên không mất lượt vì lỗi hệ thống). */
async function refundTurn(db: Db, userId: string, day: string) {
  for (let i = 0; i < 4; i++) {
    const { data: u } = await db.from("tutor_usage").select("count").eq("user_id", userId).eq("day", day).maybeSingle();
    if (!u?.count) return;
    const { data } = await db.from("tutor_usage").update({ count: u.count - 1 }).eq("user_id", userId).eq("day", day).eq("count", u.count).select("count");
    if (data?.length) return;
  }
}

/** Giá ước tính mỗi 1 triệu token (USD), cùng mức với scripts/generate-questions.mjs và scripts/feedback/lib.mjs. */
const price = (model: string) => (model.includes("opus") ? { in: 4, out: 20 } : { in: 2, out: 10 });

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

/** Gia sư AI. Có thể gắn một câu hỏi cụ thể từ bài đã nộp (kiểm tra quyền sở hữu phía server). */
export async function askTutor(messages: ChatMsg[], ctx?: { attemptId: string; questionId: string }): Promise<{ reply?: string; error?: string; left?: number; limit?: number; mode?: TutorMode; calmed?: boolean; reaction?: "explain" | "roast" | "facepalm" | "proud" | "shock" }> {
  const me = await getMe();
  if (!me) return { error: "Vui lòng đăng nhập để hỏi gia sư AI." };
  if (!process.env.ANTHROPIC_API_KEY) return { error: "Gia sư AI chưa được cấu hình." };
  const clean = messages.filter((m) => (m.role === "user" || m.role === "assistant") && m.content?.trim()).slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!clean.length || clean[clean.length - 1].role !== "user") return { error: "Câu hỏi trống." };

  const db = adminDb();
  const day = todayVN();
  const { plan, tutorPerDay: limit } = await getAccess(me.id);
  let used: number | null;
  try { used = await reserveTurn(db, me.id, day, limit); } catch { return { error: "Gia sư AI đang bận, vui lòng thử lại." }; }
  if (used === null) return { error: limitMsg(limit, planDef(plan).name), left: 0, limit };

  let context = "";
  let correct: boolean | null = null; // học viên làm đúng câu đang xét không (để chọn video phản ứng của Ngưu AI)
  if (ctx) {
    const { data: att } = await db.from("attempts").select("answers, submitted_at, question_ids").eq("id", ctx.attemptId).eq("user_id", me.id).single();
    if (att?.submitted_at && (att.question_ids as string[]).includes(ctx.questionId)) {
      const { data: q } = await db.from("questions").select("body, options, correct_answer, explanation, topic").eq("id", ctx.questionId).single();
      if (q) correct = (att.answers as Record<string, string>)[ctx.questionId] === q.correct_answer;
      if (q) context = `\n\nCâu hỏi đang xét (chủ đề ${q.topic}):\n${q.body}\n${Object.entries(q.options as Record<string, string>).map(([k, v]) => `${k}. ${v}`).join("\n")}\nĐáp án đúng: ${q.correct_answer}\nGiải thích có sẵn: ${q.explanation || "(không có)"}\nHọc sinh đã chọn: ${(att.answers as Record<string, string>)[ctx.questionId] ?? "(bỏ trống)"}`;
    }
  }

  // chế độ lấy từ máy chủ (không tin trình duyệt): "Bố Đời" chỉ khi đã lưu đồng ý; tin nhắn có dấu hiệu cần quan tâm thì lượt này nghiêm túc
  const [{ mode }, profile] = await Promise.all([tutorModeOf(me.id), tutorProfileText(me.id).catch(() => "- (Chưa đọc được hồ sơ học viên.)")]);
  const care = mode === "roast" && needsCare(clean[clean.length - 1].content);
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  try {
    const res = await anthropic().messages.create({ model, max_tokens: 1500, system: systemPrompt(mode, profile, care) + context, messages: clean });
    const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim();
    // sổ chi tiêu AI: mỗi lượt hỏi một dòng (xem scripts/ai-ledger.mjs, trang Quản trị → Phân tích)
    const p = price(model), tin = res.usage?.input_tokens ?? 0, tout = res.usage?.output_tokens ?? 0;
    await db.from("ai_spend").insert({ label: mode === "roast" ? "Gia sư AI · Bố Đời" : "Gia sư AI", tokens_in: tin, tokens_out: tout, usd: Number(((tin * p.in + tout * p.out) / 1e6).toFixed(4)) });
    return { reply: reply || "Xin lỗi, mình chưa trả lời được. Bạn thử diễn đạt lại nhé.", left: limit - used - 1, limit, mode, calmed: care,
      // video phản ứng: câu đang xét làm đúng → khen; sai → Bố Đời bó tay / nghiêm túc giảng; hỏi tự do ở Bố Đời → cà khịa (thỉnh thoảng sốc)
      reaction: care ? "explain" : correct === true ? "proud" : correct === false ? (mode === "roast" ? "facepalm" : "explain") : mode === "roast" ? (Math.random() < 0.25 ? "shock" : "roast") : "explain" };
  } catch (e) {
    console.error("tutor failed:", e, String(e).includes("401") ? `khóa: ${keyHint()}` : "");
    await refundTurn(db, me.id, day);
    return { error: "Gia sư AI đang bận, vui lòng thử lại sau ít phút." };
  }
}
