import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { STAFF_TODO, TICKET_STATUS, TICKET_TYPES, isTicketStatus, type TicketStatus, type TicketType } from "@/lib/vip";

export const metadata = { title: "Hỗ trợ VIP – Quản trị" };
const TONE = { warn: "!bg-warning-bg !text-warning", info: "!bg-brand-soft !text-brand-text", ok: "!bg-success-bg !text-success", muted: "!bg-slate-100 !text-slate-600" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

export default async function Page({ searchParams }: { searchParams: Promise<{ st?: string }> }) {
  const me = await requireAdmin("vip");
  const { st = "todo" } = await searchParams;
  const db = adminDb();
  let q = db.from("vip_tickets").select("id, type, title, status, assignee, rating, created_at, updated_at, profiles!vip_tickets_user_id_fkey(full_name, phone)").order("updated_at", { ascending: false }).limit(200);
  if (st === "todo") q = q.in("status", STAFF_TODO);
  else if (st === "mine") q = q.eq("assignee", me.id).neq("status", "closed");
  else if (isTicketStatus(st)) q = q.eq("status", st);
  const { data } = await q;
  const tab = (key: string, label: string) => <Link key={key} href={`/admin/vip?st=${key}`} aria-current={st === key ? "page" : undefined} className={`inline-flex min-h-[2.25rem] items-center rounded-lg px-3 text-sm font-semibold ${st === key ? "bg-brand text-white" : "border border-slate-200 bg-surface hover:border-brand hover:text-brand-text"}`}>{label}</Link>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Hỗ trợ VIP</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Yêu cầu của học viên VIP Full. Mở yêu cầu để trả lời, đổi trạng thái và ghi nhận buổi tư vấn đã dùng (trừ định mức). Lịch tư vấn xác nhận thủ công với học viên theo khung giờ họ ghi.</p>
      </div>
      <div className="flex flex-wrap gap-2">{tab("todo", "Cần xử lý")}{tab("mine", "Tôi phụ trách")}{tab("waiting_student", "Chờ học viên")}{tab("resolved", "Đã xử lý")}{tab("closed", "Đã đóng")}{tab("all", "Tất cả")}</div>
      {!data?.length ? <p className="card text-sm text-muted">Không có yêu cầu nào.</p> : (
        <ul className="card divide-y divide-slate-100 !p-0">
          {data.map((t) => {
            const s = TICKET_STATUS[t.status as TicketStatus], who = t.profiles as unknown as { full_name: string; phone: string | null } | null;
            return (
              <li key={t.id}><Link href={`/admin/vip/${t.id}`} className="flex flex-wrap items-center gap-2 px-4 py-3 hover:bg-mist">
                <span className="min-w-0 flex-1 basis-72"><b className="block truncate">{t.title}</b><span className="text-xs text-muted">{who?.full_name}{who?.phone ? ` · ${who.phone}` : ""} · {TICKET_TYPES[t.type as TicketType]} · cập nhật {when(t.updated_at)}{t.assignee === me.id ? " · bạn phụ trách" : t.assignee ? "" : " · chưa ai nhận"}{t.rating ? ` · ${t.rating}★` : ""}</span></span>
                <span className={`chip ${TONE[s.tone]}`}>{s.label}</span>
              </Link></li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
