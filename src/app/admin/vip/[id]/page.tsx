import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { getVipState } from "@/lib/vip-data";
import { SESSION_KINDS, TICKET_STATUS, TICKET_TYPES, TYPE_SESSION, type SessionKind, type TicketStatus, type TicketType } from "@/lib/vip";
import { ConfirmButton } from "@/components/ConfirmButton";
import { recordSessionAction, setTicketStatusAction, staffReplyAction } from "../../vip-actions";

export const metadata = { title: "Yêu cầu VIP – Quản trị" };
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
const STATUSES = Object.keys(TICKET_STATUS) as TicketStatus[];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await requireAdmin("vip");
  const { id } = await params;
  const { ok, error } = await searchParams;
  const db = adminDb();
  const { data: t } = await db.from("vip_tickets").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: msgs }, { data: student }, vip, { data: sessions }] = await Promise.all([
    db.from("vip_messages").select("id, staff, body, created_at, author").eq("ticket_id", id).order("created_at"),
    db.from("profiles").select("full_name, phone, target, exam_date").eq("id", t.user_id).maybeSingle(),
    getVipState(t.user_id),
    db.from("vip_sessions").select("kind, used_at, note").eq("user_id", t.user_id).order("used_at", { ascending: false }).limit(20),
  ]);
  const authors = [...new Set((msgs ?? []).filter((m) => m.staff).map((m) => m.author))];
  const { data: staff } = authors.length ? await db.from("profiles").select("id, full_name").in("id", authors) : { data: [] as { id: string; full_name: string }[] };
  const staffName = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  const suggest = TYPE_SESSION[t.type as TicketType];

  return (
    <div className="space-y-4">
      <nav className="text-sm"><Link href="/admin/vip" className="font-semibold text-brand-text hover:underline">← Hỗ trợ VIP</Link></nav>
      <div className="card space-y-1">
        <h1 className="text-xl font-bold">{t.title}</h1>
        <p className="text-sm text-muted">{TICKET_TYPES[t.type as TicketType]} · gửi {when(t.created_at)} · <b>{TICKET_STATUS[t.status as TicketStatus].label}</b>{t.assignee ? (t.assignee === me.id ? " · bạn phụ trách" : " · đã có người phụ trách") : " · chưa ai nhận"}</p>
        <p className="text-sm"><b>{student?.full_name}</b>{student?.phone && <> · <a href={`tel:${student.phone}`} className="text-brand-text">{student.phone}</a></>}{student?.target ? ` · mục tiêu: ${student.target}` : ""}{student?.exam_date ? ` · ngày thi: ${student.exam_date}` : ""}</p>
        {t.preferred_time && <p className="text-sm">Khung giờ mong muốn: <b>{t.preferred_time}</b></p>}
        {t.rating && <p className="text-sm">Đánh giá: {t.rating}★ {t.rating_note ? `· “${t.rating_note}”` : ""}</p>}
      </div>
      {ok && <p className="rounded-xl bg-success-bg p-3 text-sm text-emerald-800">Đã lưu.</p>}
      {error && <p role="alert" className="rounded-xl bg-danger-bg p-3 text-sm text-danger">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-3">
          <ol className="space-y-2">
            {(msgs ?? []).map((m) => (
              <li key={m.id} className={`rounded-2xl p-3 text-sm ${m.staff ? "ml-8 bg-brand-soft" : "mr-8 bg-mist"}`}>
                <p className="mb-1 text-xs font-semibold text-muted">{m.staff ? staffName.get(m.author) ?? "Nhân viên" : student?.full_name ?? "Học viên"} · {when(m.created_at)}</p>
                <p className="whitespace-pre-wrap">{m.body}</p>
              </li>
            ))}
          </ol>
          <form action={staffReplyAction.bind(null, id)} className="card space-y-2">
            <label htmlFor="body" className="label">Trả lời học viên</label>
            <textarea id="body" name="body" required rows={4} maxLength={5000} className="input" />
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="rs" className="text-sm text-muted">Sau khi gửi, chuyển sang</label>
              <select id="rs" name="status" defaultValue="waiting_student" className="input !w-auto">{STATUSES.map((s) => <option key={s} value={s}>{TICKET_STATUS[s].label}</option>)}</select>
              <button className="btn">Gửi trả lời</button>
            </div>
          </form>
        </div>

        <aside className="space-y-3">
          <form action={setTicketStatusAction.bind(null, id)} className="card space-y-2">
            <h2 className="font-bold">Trạng thái</h2>
            <select name="status" defaultValue={t.status} aria-label="Trạng thái" className="input">{STATUSES.map((s) => <option key={s} value={s}>{TICKET_STATUS[s].label}</option>)}</select>
            {t.assignee !== me.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="assign" value="me" defaultChecked={!t.assignee} /> Tôi nhận phụ trách</label>}
            <button className="btn-outline w-full justify-center">Lưu trạng thái</button>
          </form>

          <section className="card space-y-2">
            <h2 className="font-bold">Buổi tư vấn</h2>
            {!vip.active ? <p className="text-sm text-danger">Học viên không còn hạn VIP.</p> : (
              <>
                <ul className="space-y-1 text-sm">{(Object.keys(SESSION_KINDS) as SessionKind[]).map((k) => <li key={k} className="flex justify-between gap-2"><span>{SESSION_KINDS[k]}</span><b className={vip.quota[k].left ? "" : "text-danger"}>{vip.quota[k].left}/{vip.quota[k].total}</b></li>)}</ul>
                <form action={recordSessionAction.bind(null, id)} className="space-y-2 border-t border-slate-100 pt-2">
                  <select name="kind" defaultValue={suggest ?? ""} required aria-label="Loại buổi" className="input"><option value="" disabled>— Loại buổi —</option>{(Object.keys(SESSION_KINDS) as SessionKind[]).map((k) => <option key={k} value={k} disabled={!vip.quota[k].left}>{SESSION_KINDS[k]}</option>)}</select>
                  <input name="note" maxLength={500} className="input" placeholder="Kết quả buổi tư vấn (ngắn)" aria-label="Kết quả" />
                  <ConfirmButton className="btn-outline w-full justify-center" title="Ghi nhận đã dùng 1 buổi?" message="Trừ 1 buổi khỏi định mức của học viên. Chỉ ghi khi buổi tư vấn đã diễn ra." confirmText="Ghi nhận">Ghi nhận buổi đã dùng</ConfirmButton>
                </form>
              </>
            )}
            {!!sessions?.length && <details className="text-xs text-muted"><summary className="cursor-pointer font-semibold text-brand-text">Đã dùng ({sessions.length})</summary><ul className="mt-1 space-y-0.5">{sessions.map((s, i) => <li key={i}>{when(s.used_at)} · {SESSION_KINDS[s.kind as SessionKind]}{s.note ? ` · ${s.note}` : ""}</li>)}</ul></details>}
          </section>
        </aside>
      </div>
    </div>
  );
}
