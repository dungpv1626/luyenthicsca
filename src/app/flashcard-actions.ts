"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { deckOf, frontKey, parseImport } from "@/lib/flashcards";
import { rateCard } from "@/lib/flashcard-data";
import { inScope, subjectScope } from "@/lib/reviewer";
import type { Rating } from "@/lib/srs";

/** Học viên tự chấm một thẻ sau khi lật (1 Quên · 2 Khó · 3 Được · 4 Dễ). */
export async function rateFlashcardAction(cardId: string, rating: number) {
  const me = await requireMe("/the-ghi-nho");
  if (![1, 2, 3, 4].includes(rating) || typeof cardId !== "string") return { ok: false };
  return rateCard(me.id, cardId, rating as Rating);
}

/** Nhân viên được làm với thẻ của môn này không (giáo viên chỉ môn được gán). */
async function staffFor(subject: string) {
  const me = await requireAdmin("questions");
  if (!inScope(await subjectScope(me), subject)) redirect("/khong-co-quyen?area=questions");
  return me;
}

const back = (deck: string, status: string, msg: string) => redirect(`/admin/the-ghi-nho?deck=${deck}&status=${status}&ok=${encodeURIComponent(msg)}`);

/** Sửa nội dung thẻ và (tùy nút bấm) duyệt / loại / để nháp. */
export async function saveFlashcardAction(id: string, fd: FormData) {
  const db = adminDb();
  const { data: card } = await db.from("flashcards").select("deck, subject, status").eq("id", id).single();
  if (!card) redirect("/admin/the-ghi-nho");
  const me = await staffFor(card.subject);
  const front = String(fd.get("front") ?? "").trim().slice(0, 500), backText = String(fd.get("back") ?? "").trim().slice(0, 1000);
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  const decision = String(fd.get("decision") ?? "");
  const status = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : decision === "draft" ? "draft" : card.status;
  if (!front || !backText) back(card.deck, card.status, "Thẻ phải có cả mặt trước và mặt sau.");
  await db.from("flashcards").update({ front, back: backText, note, status, reviewed_by: me.id, reviewed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/the-ghi-nho");
  back(card.deck, card.status, status === "approved" ? "Đã duyệt thẻ." : status === "rejected" ? "Đã loại thẻ." : "Đã lưu.");
}

/** Duyệt nhanh mọi thẻ nháp đang hiện trong danh sách (đã xem qua). */
export async function approveManyAction(ids: string[], deck: string) {
  const d = deckOf(deck);
  if (!d) redirect("/admin/the-ghi-nho");
  const me = await staffFor(d.subject);
  const list = ids.filter((x) => typeof x === "string").slice(0, 200);
  if (list.length) await adminDb().from("flashcards").update({ status: "approved", reviewed_by: me.id, reviewed_at: new Date().toISOString() }).in("id", list).eq("deck", deck).eq("status", "draft");
  revalidatePath("/admin/the-ghi-nho");
  back(deck, "draft", `Đã duyệt ${list.length} thẻ.`);
}

/** Nhập thẻ bằng văn bản: mỗi dòng "mặt trước | mặt sau | ghi chú". Bỏ thẻ trùng mặt trước trong cùng bộ. */
export async function importFlashcardsAction(fd: FormData) {
  const deck = String(fd.get("deck") ?? "");
  const d = deckOf(deck);
  if (!d) redirect("/admin/the-ghi-nho");
  const me = await staffFor(d.subject);
  const rows = parseImport(String(fd.get("text") ?? "")).slice(0, 500);
  const approve = fd.get("approve") === "on";
  const db = adminDb();
  const { data: existing } = await db.from("flashcards").select("front").eq("deck", deck).neq("status", "rejected").limit(5000);
  const seen = new Set((existing ?? []).map((r) => frontKey(r.front)));
  const { data: last } = await db.from("flashcards").select("position").eq("deck", deck).order("position", { ascending: false }).limit(1);
  let pos = (last?.[0]?.position ?? 0) + 1;
  const now = new Date().toISOString();
  const ins = rows.filter((r) => { const k = frontKey(r.front); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ deck, subject: d.subject, front: r.front, back: r.back, note: r.note, status: approve ? "approved" : "draft", origin: "manual", position: pos++, created_by: me.id, ...(approve ? { reviewed_by: me.id, reviewed_at: now } : {}) }));
  if (ins.length) { const { error } = await db.from("flashcards").insert(ins); if (error) back(deck, "draft", `Lỗi: ${error.message}`); }
  revalidatePath("/admin/the-ghi-nho");
  back(deck, approve ? "approved" : "draft", `Đã thêm ${ins.length} thẻ${rows.length > ins.length ? `, bỏ ${rows.length - ins.length} thẻ trùng` : ""}.`);
}
