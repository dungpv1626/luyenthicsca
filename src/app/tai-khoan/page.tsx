import { redirect } from "next/navigation";
import { isStaff, requireMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/Section";
import { ProfileForm } from "@/components/ProfileForm";

export const metadata = { title: "Thông tin cá nhân" };

export default async function Page() {
  const me = await requireMe("/tai-khoan");
  if (isStaff(me.role)) redirect("/admin");
  const db = adminDb();
  const { data: p } = await db.from("profiles").select("full_name, phone, audience, target, exam_date").eq("id", me.id).maybeSingle();
  // ảnh đại diện đọc riêng: chưa chạy migration 0026 thì cột chưa có, trang vẫn mở được
  const { data: a } = await db.from("profiles").select("avatar_url").eq("id", me.id).maybeSingle();
  return (
    <div>
      <PageHeader en="My profile" vi="Thông tin cá nhân">Tên, ảnh đại diện, mục tiêu và ngày thi. Ngưu AI và lộ trình dùng các thông tin này để cá nhân hóa cho bạn.</PageHeader>
      <ProfileForm email={me.email} initial={{ full_name: p?.full_name ?? "", phone: p?.phone ?? "", audience: p?.audience ?? "", target: p?.target ?? "", exam_date: p?.exam_date ?? "", avatar_url: (a as { avatar_url?: string | null } | null)?.avatar_url ?? null }} />
    </div>
  );
}
