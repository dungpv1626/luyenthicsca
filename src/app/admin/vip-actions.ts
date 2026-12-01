"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { getVipState } from "@/lib/vip-data";
import { isSessionKind, isTicketStatus, SESSION_KINDS } from "@/lib/vip";

const back = (id: string, m: string): never => redirect(`/admin/vip/${id}?${m}`);
const touch = (id: string, patch: Record<string, unknown>) => adminDb().from("vip_tickets").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);

/** Nhân viên trả lời; có thể đổi trạng thái cùng lúc (mặc định: chờ học viên bổ sung). Tự nhận việc nếu chưa ai nhận. */
export async function staffReplyAction(id: string, fd: FormData) {
  const me = await requireAdmin("vip");
  const body = String(fd.get("body") ?? "").trim().slice(0, 5000);
  const status = fd.get("status");
  if (!body) back(id, "error=" + encodeURIComponent("Hãy nhập nội dung trả lời."));
  const db = adminDb();
  const { data: t } = await db.from("vip_tickets").select("assignee").eq("id", id).maybeSingle();
  if (!t) redirect("/admin/vip");
  await db.from("vip_messages").insert({ ticket_id: id, author: me.id, staff: true, body });
  await touch(id, { status: isTicketStatus(status) ? status : "waiting_student", ...(t!.assignee ? {} : { assignee: me.id }) });
  revalidatePath("/admin", "layout");
  back(id, "ok=replied");
}

export async function setTicketStatusAction(id: string, fd: FormData) {
  const me = await requireAdmin("vip");
  const status = fd.get("status");
  if (!isTicketStatus(status)) back(id, "error=status");
  const assign = fd.get("assign") === "me";
  await touch(id, { status, ...(assign ? { assignee: me.id } : {}) });
  revalidatePath("/admin", "layout");
  back(id, "ok=status");
}

/** Ghi nhận một buổi tư vấn đã dùng (trừ định mức). Chặn khi học viên hết hạn VIP hoặc hết buổi loại đó. */
export async function recordSessionAction(id: string, fd: FormData) {
  const me = await requireAdmin("vip");
  const kind = fd.get("kind"), note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!isSessionKind(kind)) back(id, "error=" + encodeURIComponent("Chọn loại buổi tư vấn."));
  const db = adminDb();
  const { data: t } = await db.from("vip_tickets").select("user_id").eq("id", id).maybeSingle();
  if (!t) redirect("/admin/vip");
  const st = await getVipState(t!.user_id);
  if (!st.active) back(id, "error=" + encodeURIComponent("Học viên không còn hạn VIP."));
  if (st.quota[kind as keyof typeof SESSION_KINDS].left <= 0) back(id, "error=" + encodeURIComponent(`Học viên đã dùng hết buổi “${SESSION_KINDS[kind as keyof typeof SESSION_KINDS]}”. Muốn hỗ trợ thêm cần quản trị phê duyệt.`));
  await db.from("vip_sessions").insert({ user_id: t!.user_id, ticket_id: id, kind, staff: me.id, note: note || null });
  await db.from("vip_messages").insert({ ticket_id: id, author: me.id, staff: true, body: `Đã ghi nhận 1 buổi ${SESSION_KINDS[kind as keyof typeof SESSION_KINDS].toLowerCase()}${note ? `: ${note}` : "."}` });
  await touch(id, {});
  back(id, "ok=session");
}
