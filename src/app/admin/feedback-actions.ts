"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { inScope, subjectScope } from "@/lib/reviewer";
import { TEMPLATES } from "@/lib/templates/index.ts";
import { OPEN_STATUSES, historyEntry, nextStatus, type FeedbackAction, type FeedbackStatus, type HistoryEntry } from "@/lib/template-feedback";
import { dispatchFeedbackJob } from "@/lib/feedback-dispatch";

/** Trang quay về: chỉ trong khu quản trị khuôn / góp ý. */
const backOf = (fd: FormData, key?: string) => {
  const b = String(fd.get("back") ?? "");
  return (b.startsWith("/admin/templates") || b.startsWith("/admin/gop-y-khuon")) && !b.includes("//") ? b : key ? `/admin/templates/${encodeURIComponent(key)}#gop-y` : "/admin/gop-y-khuon";
};
const withMsg = (url: string, msg: string) => {
  const [path, hash] = url.split("#");
  const u = new URL(path, "http://x");
  u.searchParams.delete("ok"); u.searchParams.delete("error");
  for (const [k, v] of new URLSearchParams(msg)) u.searchParams.set(k, v);
  return u.pathname + u.search + (hash ? `#${hash}` : "");
};
const fail = (back: string, text: string): never => redirect(withMsg(back, "error=" + encodeURIComponent(text)));

/** Người được góp ý / quyết định: giáo viên duyệt (đúng môn) hoặc quản trị cấp cao. */
async function guard(templateKey: string, back: string) {
  const me = await requireAdmin("questions");
  if (me.role !== "super_admin" && me.role !== "academic_reviewer") fail(back, "Chỉ giáo viên duyệt chuyên môn hoặc quản trị cấp cao mới góp ý / quyết định sửa khuôn.");
  const tpl = TEMPLATES.find((t) => t.key === templateKey);
  if (!tpl || !inScope(await subjectScope(me), tpl.subject)) fail(back, "Khuôn này không thuộc môn bạn phụ trách.");
  return { me, tpl: tpl! };
}

type Row = { id: string; template_key: string; status: FeedbackStatus; history: HistoryEntry[]; revision: number; author: string; note: string };
async function load(id: string) {
  const { data } = await adminDb().from("template_feedback").select("id, template_key, status, history, revision, author, note").eq("id", id).maybeSingle();
  return data as Row | null;
}

/** Chuyển trạng thái an toàn: chỉ cập nhật khi trạng thái trong DB vẫn đúng như lúc đọc (tránh hai người bấm cùng lúc). */
async function transition(row: Row, action: FeedbackAction, patch: Record<string, unknown>, entry: HistoryEntry, back: string) {
  const to = nextStatus(row.status, action);
  if (!to) fail(back, "Góp ý đã đổi trạng thái, hãy tải lại trang.");
  const { data, error } = await adminDb().from("template_feedback")
    .update({ ...patch, status: to, history: [...(row.history ?? []), entry], updated_at: new Date().toISOString() })
    .eq("id", row.id).eq("status", row.status).select("id");
  if (error || !data?.length) fail(back, "Góp ý đã đổi trạng thái, hãy tải lại trang.");
  return to!;
}

const done = (back: string, ok: string) => { revalidatePath("/admin", "layout"); redirect(withMsg(back, `ok=${ok}`)); };

/** Gửi góp ý sửa khuôn. Mỗi khuôn chỉ có một góp ý mở: nếu đang chờ AI, góp ý mới được gộp vào; nếu AI đang sửa / đã đề xuất thì hướng giáo viên sang đề xuất đó. */
export async function createTemplateFeedbackAction(templateKey: string, fd: FormData) {
  const back = backOf(fd, templateKey);
  const { me, tpl } = await guard(templateKey, back);
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000);
  if (note.length < 5) fail(back, "Hãy mô tả cụ thể cần sửa gì (ít nhất vài chữ).");
  const db = adminDb();
  const { data: open } = await db.from("template_feedback").select("id, template_key, status, history, revision, author, note")
    .eq("template_key", templateKey).in("status", OPEN_STATUSES).order("created_at", { ascending: false }).limit(1);
  const cur = open?.[0] as Row | undefined;
  if (cur && cur.status !== "pending" && cur.status !== "needs_human") {
    fail(back, cur.status === "proposed" ? "Khuôn này đang có đề xuất sửa chờ xem. Hãy xem đề xuất; nếu chưa ổn, bấm “Chưa ổn” và ghi thêm góp ý." : cur.status === "reverting" ? "Khuôn đang được hoàn tác. Hãy chờ xong rồi góp ý." : "AI đang xử lý góp ý trước cho khuôn này. Hãy chờ đề xuất rồi góp ý tiếp.");
  }
  let id: string;
  if (cur) {
    await transition(cur, "add_note", {}, historyEntry("feedback", me.id, note), back);
    id = cur.id;
  } else {
    const { data, error } = await db.from("template_feedback").insert({ template_key: templateKey, subject: tpl.subject, author: me.id, note, history: [historyEntry("created", me.id, note)] }).select("id").single();
    if (error || !data) fail(back, "Không lưu được góp ý. Hãy thử lại.");
    id = data!.id;
  }
  await dispatchFeedbackJob("draft", id);
  done(back, "feedback");
}

/** "Chưa ổn": gửi lại cho AI kèm góp ý mới. */
export async function reviseFeedbackAction(id: string, fd: FormData) {
  const row = await load(id);
  const back = backOf(fd, row?.template_key);
  if (!row) fail(back, "Không tìm thấy góp ý.");
  const { me } = await guard(row!.template_key, back);
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000);
  if (note.length < 5) fail(back, "Hãy ghi rõ đề xuất chưa ổn ở đâu để AI sửa tiếp.");
  await transition(row!, "revise", { revision: row!.revision + 1 }, historyEntry("feedback", me.id, note), back);
  await dispatchFeedbackJob("draft", id);
  done(back, "revised");
}

/** "Áp dụng": giáo viên đồng ý với câu mẫu sau khi sửa. Phần đưa lên website và tạo lại biến thể chạy nền (GitHub Actions). */
export async function approveFeedbackAction(id: string, fd: FormData) {
  const row = await load(id);
  const back = backOf(fd, row?.template_key);
  if (!row) fail(back, "Không tìm thấy góp ý.");
  const { me } = await guard(row!.template_key, back);
  await transition(row!, "approve", { decided_by: me.id, decided_at: new Date().toISOString() }, historyEntry("approved", me.id, "Giáo viên đồng ý áp dụng bản sửa."), back);
  await dispatchFeedbackJob("apply", id);
  done(back, "approved");
}

/** Hủy góp ý: người gửi hoặc quản trị cấp cao. */
export async function cancelFeedbackAction(id: string, fd: FormData) {
  const row = await load(id);
  const back = backOf(fd, row?.template_key);
  if (!row) fail(back, "Không tìm thấy góp ý.");
  const { me } = await guard(row!.template_key, back);
  if (me.role !== "super_admin" && row!.author !== me.id) fail(back, "Chỉ người gửi góp ý hoặc quản trị cấp cao mới hủy được.");
  await transition(row!, "cancel", {}, historyEntry("cancelled", me.id, "Hủy góp ý."), back);
  done(back, "cancelled");
}

/** Hoàn tác bản sửa đã áp dụng (quản trị cấp cao): khuôn và các biến thể được sinh lại như trước; câu sửa tay sau đó giữ nguyên. */
export async function undoFeedbackAction(id: string, fd: FormData) {
  const row = await load(id);
  const back = backOf(fd, row?.template_key);
  if (!row) fail(back, "Không tìm thấy góp ý.");
  const { me } = await guard(row!.template_key, back);
  if (me.role !== "super_admin") fail(back, "Chỉ quản trị cấp cao mới hoàn tác được bản sửa đã áp dụng.");
  const { data: newer } = await adminDb().from("template_feedback").select("id").eq("template_key", row!.template_key).in("status", OPEN_STATUSES).limit(1);
  if (newer?.length) fail(back, "Khuôn đang có góp ý khác chưa xong. Hãy xử lý hoặc hủy góp ý đó trước khi hoàn tác.");
  await transition(row!, "undo", {}, historyEntry("undo", me.id, "Yêu cầu hoàn tác bản sửa."), back);
  await dispatchFeedbackJob("apply", id);
  done(back, "undo");
}
