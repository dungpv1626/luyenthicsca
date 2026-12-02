"use server";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { AUDIENCES } from "@/lib/constants";

export type ProfileState = { ok?: boolean; error?: string } | null;

const TYPES: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" };

/**
 * Cập nhật thông tin cá nhân (trang /tai-khoan): họ tên, điện thoại, đối tượng, mục tiêu, ngày thi, ảnh đại diện.
 * Ảnh đã được thu nhỏ ở trình duyệt (≤ 512 KB, webp/png/jpeg), lưu vào Storage bucket "avatars" bằng quyền máy chủ (migration 0026).
 */
export async function updateProfileAction(_: ProfileState, fd: FormData): Promise<ProfileState> {
  const me = await requireMe("/tai-khoan");
  const full_name = String(fd.get("full_name") ?? "").trim().replace(/\s+/g, " ");
  const phone = String(fd.get("phone") ?? "").replace(/[^\d+]/g, "");
  const audience = String(fd.get("audience") ?? "");
  const target = String(fd.get("target") ?? "").trim().slice(0, 160);
  const exam_date = String(fd.get("exam_date") ?? "");
  if (full_name.length < 2 || full_name.length > 80) return { error: "Họ tên cần từ 2 đến 80 ký tự." };
  if (phone && !/^\+?\d{9,12}$/.test(phone)) return { error: "Số điện thoại chưa đúng." };
  if (exam_date && !/^\d{4}-\d{2}-\d{2}$/.test(exam_date)) return { error: "Ngày thi chưa đúng." };

  const patch: Record<string, string | null> = {
    full_name, phone: phone || null, target: target || null, exam_date: exam_date || null,
    ...(audience in AUDIENCES ? { audience } : {}),
  };

  const db = adminDb();
  const file = fd.get("avatar");
  if (fd.get("remove_avatar") === "1") patch.avatar_url = null;
  else if (file instanceof File && file.size > 0) {
    const ext = TYPES[file.type];
    if (!ext) return { error: "Ảnh cần là JPG, PNG hoặc WEBP." };
    if (file.size > 512 * 1024) return { error: "Ảnh quá lớn (tối đa 512 KB)." };
    const path = `${me.id}/${Date.now()}.${ext}`;
    const { error } = await db.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: true });
    if (error) return { error: "Chưa tải được ảnh lên (quản trị cần chạy migration 0026)." };
    patch.avatar_url = db.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  const { error } = await db.from("profiles").update(patch).eq("id", me.id);
  if (error) return { error: "Chưa lưu được, thử lại sau." };
  revalidatePath("/", "layout");
  return { ok: true };
}
