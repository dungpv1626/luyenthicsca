import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { TICKET_STATUS, TICKET_TYPES, type TicketStatus, type TicketType } from "@/lib/vip";
import { SubmitButton } from "@/components/SubmitButton";
import { rateTicketAction, replyTicketAction } from "../../vip-actions";

export const metadata = { title: "Yêu cầu hỗ trợ VIP" };
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
const OK: Record<string, string> = { created: "Đã gửi yêu cầu. Nhân viên sẽ phản hồi tại đây.", replied: "Đã gửi.", rated: "Cảm ơn bạn đã đánh giá." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const me = await requireStudent(`/vip-support/${id}`);
  const { ok, error } = await searchParams;
  const db = adminDb();
  const { data: t } = await db.from("vip_tickets").select("*").eq("id", id).eq("user_id", me.id).maybeSingle();
  if (!t) notFound();
  const { data: msgs } = await db.from("vip_messages").select("id, staff, body, created_at").eq("ticket_id", id).order("created_at");
  const st = TICKET_STATUS[t.status as TicketStatus];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="text-sm"><Link href="/vip-support" className="font-semibold text-brand-text hover:underline">← Hỗ trợ VIP</Link></nav>
      <div className="card space-y-1">
        <h1 className="text-xl font-bold">{t.title}</h1>
        <p className="text-sm text-muted">{TICKET_TYPES[t.type as TicketType]} · gửi {when(t.created_at)} · <b>{st.label}</b>{t.preferred_time ? ` · khung giờ mong muốn: ${t.preferred_time}` : ""}</p>
      </div>
      {ok && OK[ok] && <p className="rounded-xl bg-success-bg p-3 text-sm text-emerald-800">{OK[ok]}</p>}
      {error && <p role="alert" className="rounded-xl bg-danger-bg p-3 text-sm text-danger">{error}</p>}

      <ol className="space-y-2">
        {(msgs ?? []).map((m) => (
          <li key={m.id} className={`rounded-2xl p-3 text-sm ${m.staff ? "mr-8 bg-brand-soft" : "ml-8 bg-mist"}`}>
            <p className="mb-1 text-xs font-semibold text-muted">{m.staff ? "Nhân viên hỗ trợ" : "Bạn"} · {when(m.created_at)}</p>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ol>

      {t.status === "resolved" && (
        <form action={rateTicketAction.bind(null, id)} className="card space-y-2">
          <p className="font-semibold">Yêu cầu đã được xử lý. Bạn đánh giá chất lượng hỗ trợ thế nào?</p>
          <div className="flex gap-3">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="flex items-center gap-1 text-sm"><input type="radio" name="rating" value={n} required /> {n}★</label>)}</div>
          <input name="note" maxLength={500} className="input" placeholder="Góp ý thêm (không bắt buộc)" aria-label="Góp ý" />
          <SubmitButton className="btn-outline" pendingText="Đang gửi…">Gửi đánh giá và đóng yêu cầu</SubmitButton>
        </form>
      )}
      {t.status === "closed" && t.rating && <p className="text-sm text-muted">Bạn đã đánh giá {t.rating}★. Yêu cầu đã đóng.</p>}
      {t.status !== "closed" && (
        <form action={replyTicketAction.bind(null, id)} className="card space-y-2">
          <label htmlFor="body" className="label">{t.status === "waiting_student" ? "Bổ sung thông tin nhân viên cần" : "Nhắn thêm"}</label>
          <textarea id="body" name="body" required rows={3} maxLength={5000} className="input" />
          <SubmitButton pendingText="Đang gửi…">Gửi</SubmitButton>
        </form>
      )}
    </div>
  );
}
