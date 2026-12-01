"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStudent } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { getVipState } from "@/lib/vip-data";
import { isTicketType } from "@/lib/vip";

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const err = (path: string, m: string): never => redirect(`${path}?error=${encodeURIComponent(m)}`);

/** Học viên VIP gửi yêu cầu hỗ trợ (BRD 12.3). Hết hạn VIP thì không gửi được yêu cầu mới (test 18). */
export async function createTicketAction(fd: FormData) {
  const me = await requireStudent("/vip-support");
  if (!(await getVipState(me.id)).active) err("/vip-support", "Tính năng dành cho học viên đang dùng gói VIP Full.");
  const type = fd.get("type"), title = text(fd, "title", 200), body = text(fd, "body", 5000), preferred = text(fd, "preferred_time", 200);
  if (!isTicketType(type)) err("/vip-support", "Hãy chọn loại yêu cầu.");
  if (title.length < 3 || body.length < 10) err("/vip-support", "Hãy ghi tiêu đề và mô tả cụ thể (ít nhất vài câu).");
  const db = adminDb();
  const { data, error } = await db.from("vip_tickets").insert({ user_id: me.id, type, title, preferred_time: preferred || null }).select("id").single();
  if (error || !data) err("/vip-support", "Không gửi được yêu cầu, hãy thử lại.");
  await db.from("vip_messages").insert({ ticket_id: data!.id, author: me.id, staff: false, body });
  revalidatePath("/vip-support");
  redirect(`/vip-support/${data!.id}?ok=created`);
}

/** Học viên trả lời / bổ sung thông tin: yêu cầu quay lại "Đang xử lý". */
export async function replyTicketAction(id: string, fd: FormData) {
  const me = await requireStudent(`/vip-support/${id}`);
  const path = `/vip-support/${id}`;
  const db = adminDb();
  const { data: t } = await db.from("vip_tickets").select("id, status").eq("id", id).eq("user_id", me.id).maybeSingle();
  if (!t) redirect("/vip-support");
  if (t!.status === "closed") err(path, "Yêu cầu đã đóng. Hãy gửi yêu cầu mới.");
  if (!(await getVipState(me.id)).active) err(path, "Gói VIP đã hết hạn nên không gửi thêm được. Hãy gia hạn để tiếp tục.");
  const body = text(fd, "body", 5000);
  if (!body) err(path, "Hãy nhập nội dung.");
  await db.from("vip_messages").insert({ ticket_id: id, author: me.id, staff: false, body });
  await db.from("vip_tickets").update({ status: t!.status === "new" ? "new" : "in_progress", updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(path);
  redirect(`${path}?ok=replied`);
}

/** Học viên đánh giá chất lượng hỗ trợ khi yêu cầu đã xử lý; đánh giá xong thì đóng yêu cầu. */
export async function rateTicketAction(id: string, fd: FormData) {
  const me = await requireStudent(`/vip-support/${id}`);
  const rating = Math.round(Number(fd.get("rating")));
  if (!(rating >= 1 && rating <= 5)) err(`/vip-support/${id}`, "Hãy chọn số sao.");
  await adminDb().from("vip_tickets").update({ rating, rating_note: text(fd, "note", 500) || null, status: "closed", updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", me.id).eq("status", "resolved");
  revalidatePath(`/vip-support/${id}`);
  redirect(`/vip-support/${id}?ok=rated`);
}
