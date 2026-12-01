import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { SUBJECTS, vnd, type Subject } from "@/lib/constants";
import { isPaidPlan, planDef, planLabel } from "@/lib/plans";
import { ORDER_STATUS, PAYMENT_WINDOW_MIN, WEBHOOK_RESULT, needsReconcile, type OrderStatus } from "@/lib/payment";
import { expireStaleOrders } from "@/lib/orders";
import { assignWebhookAction, confirmOrder, resolveWebhookAction, setOrderStatus } from "../actions";
import { ConfirmButton } from "@/components/ConfirmButton";

export const metadata = { title: "Đơn hàng – Quản trị" };

const TONE = { warn: "!bg-warning-bg !text-warning", info: "!bg-brand-soft !text-brand-text", ok: "!bg-success-bg !text-success", bad: "!bg-danger-bg !text-danger", muted: "!bg-slate-100 !text-slate-600" } as const;
const subjectName = (s: string) => SUBJECTS[s as Subject]?.split(" (")[0] ?? s;
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
type SP = { st?: string; q?: string; ok?: string; error?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin("orders");
  const { st = "", q = "", ok, error } = await searchParams;
  await expireStaleOrders();
  const db = adminDb();

  // Tìm theo mã đơn, hoặc tên / số điện thoại học viên
  const term = q.trim();
  let userIds: string[] | null = null;
  if (term && !/^LTC/i.test(term)) {
    const { data: ppl } = await db.from("profiles").select("id").or(`full_name.ilike.%${term.replace(/[%,()]/g, "")}%,phone.ilike.%${term.replace(/[^0-9]/g, "") || "x"}%`).limit(50);
    userIds = (ppl ?? []).map((p) => p.id);
  }
  let list = db.from("orders").select("id, code, plan, plan_subjects, amount_vnd, list_price_vnd, order_type, credit_vnd, ended_at, status, created_at, paid_at, payment_ref, tests(title), courses(title), profiles(full_name, phone)").order("created_at", { ascending: false }).limit(200);
  if (st) list = list.eq("status", st);
  if (term && /^LTC/i.test(term)) list = list.ilike("code", `%${term.toUpperCase()}%`);
  if (userIds) list = list.in("user_id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]);

  const [{ data }, { data: hooks }, { data: review }] = await Promise.all([
    list,
    db.from("payment_webhooks").select("id, received_at, provider_txn_id, order_code, amount_vnd, result, payload").is("resolved_at", null).order("received_at", { ascending: false }).limit(50),
    db.from("orders").select("id").eq("status", "needs_review"),
  ]);
  const open = (hooks ?? []).filter((h) => needsReconcile(h.result));
  const ids = (data ?? []).map((o) => o.id);
  const { data: evs } = ids.length ? await db.from("order_events").select("order_id, at, from_status, to_status, note, actor").in("order_id", ids).order("at") : { data: [] };
  const events = new Map<string, NonNullable<typeof evs>>();
  for (const e of evs ?? []) events.set(e.order_id, [...(events.get(e.order_id) ?? []), e]);

  const tab = (key: string, label: string, n?: number) => (
    <Link key={key} href={`/admin/orders${key ? `?st=${key}` : ""}`} aria-current={st === key ? "page" : undefined} className={`inline-flex min-h-[2.25rem] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${st === key ? "bg-brand text-white" : "border border-slate-200 bg-surface hover:border-brand hover:text-brand-text"}`}>
      {label}{n ? <span className={`rounded-full px-1.5 text-xs font-bold ${st === key ? "bg-white/25" : "bg-danger-bg text-danger"}`}>{n}</span> : null}
    </Link>
  );
  const btn = "inline-flex min-h-[2.5rem] items-center rounded-lg px-3 font-semibold";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Đơn hàng</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Đơn chờ quá {PAYMENT_WINDOW_MIN} phút tự chuyển <b>Hết hạn thanh toán</b>; tiền về sau đó đúng mã và đúng số tiền vẫn tự kích hoạt. Chuyển lệch số tiền chuyển <b>Cần kiểm tra</b>: đối chiếu sao kê rồi bấm Xác nhận đã thu hoặc Hủy. Mọi thao tác được ghi lịch sử.</p>
      </div>
      {ok && <p className="rounded-xl bg-success-bg p-3 text-sm text-emerald-800">{ok === "assigned" ? "Đã gán giao dịch vào đơn và kích hoạt." : "Đã ghi nhận."}</p>}
      {error && <p role="alert" className="rounded-xl bg-danger-bg p-3 text-sm text-danger">{error}</p>}

      {open.length > 0 && (
        <section aria-labelledby="doi-soat" className="card space-y-3 !border-red-200">
          <h2 id="doi-soat" className="font-bold text-danger">Giao dịch chưa khớp đơn ({open.length})</h2>
          <p className="text-sm text-slate-600">Tiền đã vào tài khoản nhưng hệ thống chưa kích hoạt được (sai nội dung, lệch số tiền, đơn đã đóng). Gán vào đúng đơn, hoặc ghi chú cách đã xử lý (vd đã hoàn tiền cho người chuyển).</p>
          <ul className="divide-y divide-slate-100">
            {open.map((h) => {
              const p = (h.payload ?? {}) as { content?: string; gateway?: string; transactionDate?: string };
              return (
                <li key={h.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-72">
                    <p><b>{vnd(Number(h.amount_vnd ?? 0))}</b> · <span className="chip !bg-danger-bg !text-danger">{WEBHOOK_RESULT[h.result] ?? h.result}</span> {h.order_code && <span className="font-mono">{h.order_code}</span>}</p>
                    <p className="break-words text-muted">“{p.content ?? ""}” · {p.gateway ?? "SePay"} · mã GD {h.provider_txn_id ?? "—"} · {p.transactionDate ?? when(h.received_at)}</p>
                  </div>
                  <form action={assignWebhookAction.bind(null, h.id)} className="flex gap-2">
                    <input name="code" required defaultValue={h.order_code ?? ""} placeholder="LTCxxxxxx" aria-label="Mã đơn để gán" className="input !w-32 !py-1.5 font-mono" />
                    <ConfirmButton className={`${btn} text-success hover:bg-green-50`} title="Gán giao dịch vào đơn?" message="Đơn sẽ chuyển Đã thu và học viên được mở quyền ngay. Chỉ làm khi đã đối chiếu số tiền với giá đơn." confirmText="Gán và kích hoạt">Gán vào đơn</ConfirmButton>
                  </form>
                  <form action={resolveWebhookAction.bind(null, h.id)} className="flex gap-2">
                    <input name="note" required minLength={3} placeholder="Đã xử lý thế nào?" aria-label="Ghi chú xử lý" className="input !w-48 !py-1.5" />
                    <button className="btn-outline !py-1.5">Đã xử lý</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {tab("", "Tất cả")}{tab("needs_review", "Cần kiểm tra", review?.length)}{tab("pending", "Chờ thanh toán")}{tab("paid", "Đã thu")}{tab("expired", "Hết hạn")}{tab("cancelled", "Đã hủy")}{tab("refunded", "Đã hoàn")}
        <form className="ml-auto flex gap-2">
          {st && <input type="hidden" name="st" value={st} />}
          <input name="q" defaultValue={q} placeholder="Mã đơn, tên hoặc SĐT" aria-label="Tìm đơn" className="input !w-56 !py-1.5" />
          <button className="btn-outline !py-1.5">Tìm</button>
        </form>
      </div>

      <div className="card divide-y p-0">
        {data?.map((o) => {
          const s = ORDER_STATUS[o.status as OrderStatus] ?? { label: o.status, tone: "muted" as const };
          const who = o.profiles as unknown as { full_name: string; phone: string | null } | null;
          const ev = events.get(o.id) ?? [];
          return (
            <div key={o.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1 basis-72">
                <p className="font-medium">{o.plan && isPaidPlan(o.plan) ? `${planLabel(o.plan, o.plan_subjects, subjectName)} · ${planDef(o.plan).durationLabel}` : (o.tests as unknown as { title: string } | null)?.title ?? (o.courses as unknown as { title: string } | null)?.title} <span className="font-mono text-muted">{o.code}</span></p>
                <p className="text-muted">{who?.full_name}{who?.phone ? ` · ${who.phone}` : ""} · tạo {when(o.created_at)}{o.paid_at ? ` · thu ${when(o.paid_at)}` : ""}{o.payment_ref ? ` · GD ${o.payment_ref}` : ""}</p>
                {(o.order_type !== "new" || o.ended_at) && <p className="text-xs font-semibold text-brand-text">{o.order_type === "upgrade" ? `Nâng cấp, đã trừ ${vnd(o.credit_vnd)}` : o.order_type === "renew" ? "Gia hạn (cộng nối)" : ""}{o.ended_at ? `${o.order_type !== "new" ? " · " : ""}Kết thúc sớm do nâng cấp ${when(o.ended_at)}` : ""}</p>}
                {ev.length > 0 && <details className="text-xs text-muted"><summary className="cursor-pointer font-semibold text-brand-text">Lịch sử ({ev.length})</summary><ol className="mt-1 space-y-0.5">{ev.map((e, i) => <li key={i}>{when(e.at)}: {ORDER_STATUS[e.from_status as OrderStatus]?.label ?? e.from_status ?? "—"} → <b>{ORDER_STATUS[e.to_status as OrderStatus]?.label ?? e.to_status}</b>{e.note ? ` · ${e.note}` : ""}{e.actor ? " · quản trị" : ""}</li>)}</ol></details>}
              </div>
              <div className="text-right"><b>{vnd(o.amount_vnd)}</b>{o.list_price_vnd && o.list_price_vnd > o.amount_vnd ? <p className="text-xs text-muted line-through">{vnd(o.list_price_vnd)}</p> : null}</div>
              <span className={`chip ${TONE[s.tone]}`}>{s.label}</span>
              {["pending", "expired", "needs_review"].includes(o.status) && <>
                <form action={confirmOrder.bind(null, o.id)}><ConfirmButton className={`${btn} text-success hover:bg-green-50`} title="Xác nhận đã thu tiền?" message={`Đơn ${o.code} (${vnd(o.amount_vnd)}) sẽ chuyển sang “Đã thu” và học viên được mở quyền ngay. Chỉ xác nhận khi đã thấy tiền trong sao kê.`} confirmText="Đã nhận tiền">Xác nhận đã thu</ConfirmButton></form>
                <form action={setOrderStatus.bind(null, o.id, "cancelled")}><ConfirmButton danger className={`${btn} text-danger hover:bg-danger-bg`} title="Hủy đơn hàng?" message={`Đơn ${o.code} sẽ bị hủy. Nếu học viên đã chuyển khoản thì đây không phải việc hoàn tiền.`} confirmText="Hủy đơn">Hủy</ConfirmButton></form>
              </>}
              {o.status === "paid" && <form action={setOrderStatus.bind(null, o.id, "refunded")}><ConfirmButton danger className={`${btn} text-danger hover:bg-danger-bg`} title="Hoàn tiền đơn hàng?" message={`Đơn ${o.code} (${vnd(o.amount_vnd)}) sẽ chuyển sang “Đã hoàn” và học viên mất quyền truy cập. Hệ thống KHÔNG tự chuyển tiền lại: bạn phải hoàn tiền thủ công cho học viên.`} confirmText="Đã hoàn tiền">Hoàn tiền</ConfirmButton></form>}
            </div>
          );
        })}
        {!data?.length && <p className="p-4 text-muted">Không có đơn hàng phù hợp.</p>}
      </div>
    </div>
  );
}
