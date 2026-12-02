import { adminDb } from "./supabase/admin";
import { todayVN } from "./plan";
import { getAccess } from "./entitlement";
import { planDef } from "./plans";
import { needsCare, systemPrompt, type TutorMode } from "./tutor-persona";
import { tutorModeOf, tutorProfileText } from "./tutor-context";

/**
 * Phần dùng chung của một lượt hỏi Ngưu AI (Server Action askTutor và route trả lời chảy /api/tutor):
 * kiểm tra câu hỏi, giữ chỗ 1 lượt, dựng ngữ cảnh câu đang xét + hồ sơ học viên + lời dặn theo chế độ.
 */
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Reaction = "explain" | "roast" | "facepalm" | "proud" | "shock";
type Db = ReturnType<typeof adminDb>;

const limitMsg = (limit: number, planName: string) => limit >= 100
  ? `Bạn đã dùng hết ${limit} lượt hỏi hôm nay. Hãy quay lại vào ngày mai.`
  : `Bạn đã dùng hết ${limit} lượt hỏi hôm nay (gói ${planName}). Nâng cấp ở trang Bảng giá để hỏi nhiều hơn, hoặc quay lại vào ngày mai.`;

/** Giữ chỗ 1 lượt bằng cập nhật có điều kiện (bấm nhiều lần cùng lúc không vượt hạn mức). Trả về số lượt đã dùng trước lượt này, null nếu hết. */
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
export async function refundTurn(userId: string) {
  const db = adminDb(), day = todayVN();
  for (let i = 0; i < 4; i++) {
    const { data: u } = await db.from("tutor_usage").select("count").eq("user_id", userId).eq("day", day).maybeSingle();
    if (!u?.count) return;
    const { data } = await db.from("tutor_usage").update({ count: u.count - 1 }).eq("user_id", userId).eq("day", day).eq("count", u.count).select("count");
    if (data?.length) return;
  }
}

/** Giá ước tính mỗi 1 triệu token (USD), cùng mức với scripts/generate-questions.mjs và scripts/feedback/lib.mjs. */
/** Ước tính để ghi sổ; Haiku rẻ hơn nhiều so với Sonnet. Kiểm tra lại bảng giá Anthropic khi đổi model. */
const price = (model: string) => (model.includes("opus") ? { in: 4, out: 20 } : model.includes("haiku") ? { in: 1, out: 5 } : { in: 2, out: 10 });

/** Ghi chi phí một lượt hỏi vào sổ ai_spend. */
export async function logTutorSpend(model: string, mode: TutorMode, tin: number, tout: number) {
  const p = price(model);
  await adminDb().from("ai_spend").insert({ label: mode === "roast" ? "Gia sư AI · Bố Đời" : "Gia sư AI", tokens_in: tin, tokens_out: tout, usd: Number(((tin * p.in + tout * p.out) / 1e6).toFixed(4)) });
}

/** Lời dặn thêm khi đang gọi bằng giọng: trả lời ngắn như nói chuyện để có tiếng sớm và nghe không mệt. */
const VOICE = `

ĐANG GỌI BẰNG GIỌNG: câu trả lời sẽ được đọc thành tiếng. Trả lời NGẮN như nói chuyện, khoảng 60–130 từ, câu ngắn, không dùng bảng, không liệt kê dài, công thức ít và đơn giản. Bài dài thì nói ý chính và các bước quan trọng nhất, rồi hỏi học sinh có muốn nghe chi tiết bước nào không.`;

/** Màn hình gọi ở chế độ Bố Đời: ngắn nhưng KHÔNG được mất chất khịa (model nhỏ hay bỏ phần này nếu chỉ dặn "ngắn"). */
const VOICE_ROAST = `
Ở CHẾ ĐỘ BỐ ĐỜI KHI GỌI: ngắn nhưng PHẢI cay. Câu đầu tiên BẮT BUỘC là 1–2 câu khịa sắc, đúng tình huống (không chào hỏi lịch sự, không trả lời trơn), có ký hiệu diễn xuất [sigh]/[scoffs]/[gasps]; câu cuối là một câu "chửi yêu" giao việc. Ở giữa vẫn giảng đúng, gọn.
Ví dụ giọng (biến tấu, đừng chép):
- Học sinh: "Đạo hàm của x bình phương là gì?" → "[scoffs] Hả? Câu này mà cũng gọi tao dậy à? Lớp 11 người ta đọc thuộc rồi đấy. Đạo hàm của x bình phương là 2x, vì hạ số mũ xuống làm hệ số rồi trừ số mũ đi một. Giờ tự làm x mũ ba đi, sai là tao cho chăn bò."
- Học sinh: "Em không hiểu gia tốc." → "[sigh] Trời đất ơi, gia tốc mà không hiểu thì thi kiểu gì? Nghe cho kỹ này: gia tốc là vận tốc thay đổi nhanh hay chậm mỗi giây, a bằng độ thay đổi vận tốc chia thời gian. Xe đang 10 lên 20 mét trên giây trong 5 giây thì a bằng 2. Hiểu chưa? Chưa hiểu thì hỏi lại, đừng có gật gù giả vờ."`;

export type Prepared =
  | { ok: false; error: string; left?: number; limit?: number }
  | { ok: true; system: string; fallbackSystem: string; messages: ChatMsg[]; model: string; maxTokens: number; mode: TutorMode; care: boolean; left: number; limit: number; reaction: () => Reaction };

export async function prepareAsk(userId: string, messages: ChatMsg[], ctx?: { attemptId: string; questionId: string } | null, voice = false): Promise<Prepared> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, error: "Gia sư AI chưa được cấu hình." };
  const clean = (Array.isArray(messages) ? messages : []).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!clean.length || clean[clean.length - 1].role !== "user") return { ok: false, error: "Câu hỏi trống." };

  const db = adminDb(), day = todayVN();
  const { plan, tutorPerDay: limit } = await getAccess(userId);
  let used: number | null;
  try { used = await reserveTurn(db, userId, day, limit); } catch { return { ok: false, error: "Gia sư AI đang bận, vui lòng thử lại." }; }
  if (used === null) return { ok: false, error: limitMsg(limit, planDef(plan).name), left: 0, limit };

  let context = "", correct: boolean | null = null;
  const [{ mode }, profile, att] = await Promise.all([
    tutorModeOf(userId),
    tutorProfileText(userId).catch(() => "- (Chưa đọc được hồ sơ học viên.)"),
    ctx?.attemptId && ctx.questionId ? db.from("attempts").select("answers, submitted_at, question_ids").eq("id", ctx.attemptId).eq("user_id", userId).single().then((r) => r.data) : Promise.resolve(null),
  ]);
  if (ctx && att?.submitted_at && (att.question_ids as string[]).includes(ctx.questionId)) {
    const { data: q } = await db.from("questions").select("body, options, correct_answer, explanation, topic").eq("id", ctx.questionId).single();
    if (q) {
      correct = (att.answers as Record<string, string>)[ctx.questionId] === q.correct_answer;
      context = `\n\nCâu hỏi đang xét (chủ đề ${q.topic}):\n${q.body}\n${Object.entries(q.options as Record<string, string>).map(([k, v]) => `${k}. ${v}`).join("\n")}\nĐáp án đúng: ${q.correct_answer}\nGiải thích có sẵn: ${q.explanation || "(không có)"}\nHọc sinh đã chọn: ${(att.answers as Record<string, string>)[ctx.questionId] ?? "(bỏ trống)"}`;
    }
  }
  // chế độ lấy từ máy chủ (không tin trình duyệt); tin nhắn có dấu hiệu cần quan tâm thì lượt này nghiêm túc
  const care = mode === "roast" && needsCare(clean[clean.length - 1].content);
  return {
    ok: true, mode, care, limit, left: limit - used - 1,
    system: systemPrompt(mode, profile, care) + context + (voice ? VOICE + (mode === "roast" && !care ? VOICE_ROAST : "") : ""),
    // dùng khi lượt Bố Đời trả về rỗng (mô hình từ chối giọng cà khịa với câu hỏi đó): hỏi lại một lần ở chế độ nghiêm túc
    fallbackSystem: systemPrompt("serious", profile, false) + context + (voice ? VOICE : ""),
    messages: clean,
    // màn hình gọi ở chế độ Nghiêm túc dùng model nhỏ, nhanh (ANTHROPIC_FAST_MODEL, mặc định Haiku 5.5); chế độ Bố Đời luôn dùng
    // model chính vì model nhỏ làm mất độ xéo xắt, lời lẽ nhạt (người dùng nhận xét 02/12/2026)
    model: voice && mode !== "roast" ? process.env.ANTHROPIC_FAST_MODEL || "claude-haiku-5-5" : process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    maxTokens: voice ? 700 : 1500,
    // video phản ứng: câu đang xét làm đúng → khen; sai → Bố Đời bó tay / nghiêm túc giảng; hỏi tự do ở Bố Đời → cà khịa (thỉnh thoảng sốc)
    reaction: () => care ? "explain" : correct === true ? "proud" : correct === false ? (mode === "roast" ? "facepalm" : "explain") : mode === "roast" ? (Math.random() < 0.25 ? "shock" : "roast") : "explain",
  };
}
