import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { getVipState } from "@/lib/vip-data";
import { SESSION_KINDS, TICKET_STATUS, TICKET_TYPES, type SessionKind, type TicketStatus, type TicketType } from "@/lib/vip";
import { VIP_DISCLAIMER } from "@/lib/plans";
import { COMPANY } from "@/lib/company";
import { SubmitButton } from "@/components/SubmitButton";
import { createTicketAction } from "../vip-actions";

export const metadata = { title: "Hỗ trợ VIP" };
const TONE = { warn: "!bg-warning-bg !text-warning", info: "!bg-brand-soft !text-brand-text", ok: "!bg-success-bg !text-success", muted: "!bg-slate-100 !text-slate-600" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireStudent("/vip-support");
  const { error } = await searchParams;
  const [vip, { data: tickets }] = await Promise.all([
    getVipState(me.id),
    adminDb().from("vip_tickets").select("id, type, title, status, created_at, updated_at").eq("user_id", me.id).order("updated_at", { ascending: false }).limit(50),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="work-title">Hỗ trợ VIP</h1>
        <p className="mt-1 text-sm text-slate-600">Hỗ trợ học tập CSCA và tư vấn hồ sơ du học Trung Quốc dành cho học viên gói VIP Full. Nhân viên phản hồi ưu tiên trong giờ làm việc ({COMPANY.hours}).</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-danger-bg p-3 text-sm text-danger">{error}</p>}

      {!vip.active ? (
        <div className="card space-y-3 text-sm">
          <p>Bạn chưa có gói <b>VIP Full</b> còn hạn. Gói VIP gồm mọi quyền lợi Premium, thêm hỗ trợ học tập trực tiếp, các buổi tư vấn lộ trình, định hướng du học và rà soát hồ sơ.</p>
          <Link href="/bang-gia#plan-v1" className="btn">Xem gói VIP</Link>
          {!!tickets?.length && <p className="text-muted">Bạn vẫn xem được các yêu cầu cũ bên dưới.</p>}
        </div>
      ) : (
        <>
          <section aria-label="Buổi tư vấn còn lại" className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(SESSION_KINDS) as SessionKind[]).map((k) => (
              <div key={k} className="card !p-4">
                <p className="text-xs font-semibold text-muted">{SESSION_KINDS[k]}</p>
                <p className="mt-1 text-2xl font-black text-navy">{vip.quota[k].left}<span className="text-base font-semibold text-muted">/{vip.quota[k].total} buổi</span></p>
              </div>
            ))}
          </section>
          <p className="text-xs text-muted">Gói VIP còn hạn đến {when(vip.until!)}. Buổi chưa dùng hết hạn cùng gói. {VIP_DISCLAIMER}</p>

          <form action={createTicketAction} className="card space-y-3">
            <h2 className="font-bold">Gửi yêu cầu mới</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="type" className="label">Loại yêu cầu</label>
                <select id="type" name="type" required defaultValue="" className="input"><option value="" disabled>— Chọn —</option>{(Object.keys(TICKET_TYPES) as TicketType[]).map((k) => <option key={k} value={k}>{TICKET_TYPES[k]}</option>)}</select></div>
              <div><label htmlFor="preferred_time" className="label">Khung giờ mong muốn (nếu cần buổi tư vấn)</label>
                <input id="preferred_time" name="preferred_time" maxLength={200} className="input" placeholder="Ví dụ: tối thứ 3 hoặc thứ 5, 19:00–21:00" /></div>
            </div>
            <div><label htmlFor="title" className="label">Tiêu đề</label><input id="title" name="title" required minLength={3} maxLength={200} className="input" placeholder="Ví dụ: Chọn trường kỹ thuật ở Thượng Hải với điểm CSCA dự kiến 75" /></div>
            <div><label htmlFor="body" className="label">Mô tả</label><textarea id="body" name="body" required minLength={10} maxLength={5000} rows={5} className="input" placeholder="Mô tả cụ thể vấn đề, mục tiêu, điểm hiện tại… Tài liệu (học bạ, hồ sơ) hãy gửi qua Zalo sau khi nhân viên nhận yêu cầu." /></div>
            <SubmitButton pendingText="Đang gửi…">Gửi yêu cầu</SubmitButton>
            <p className="text-xs text-muted">Cần gấp? Gọi hoặc nhắn Zalo <a href={`tel:${COMPANY.phoneHref}`} className="font-semibold">{COMPANY.phone}</a>.</p>
          </form>
        </>
      )}

      {!!tickets?.length && (
        <section aria-labelledby="ds" className="space-y-2">
          <h2 id="ds" className="font-bold">Yêu cầu của bạn</h2>
          <ul className="card divide-y divide-slate-100 !p-0">
            {tickets.map((t) => {
              const st = TICKET_STATUS[t.status as TicketStatus];
              return (
                <li key={t.id}><Link href={`/vip-support/${t.id}`} className="flex flex-wrap items-center gap-2 px-4 py-3 hover:bg-mist">
                  <span className="min-w-0 flex-1"><b className="block truncate">{t.title}</b><span className="text-xs text-muted">{TICKET_TYPES[t.type as TicketType]} · cập nhật {when(t.updated_at)}</span></span>
                  <span className={`chip ${TONE[st.tone]}`}>{st.label}</span>
                </Link></li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
