import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { SUBJECTS, vnd, type Subject } from "@/lib/constants";
import { isPaidPlan, planDef, planLabel } from "@/lib/plans";
import { ORDER_STATUS, type OrderStatus } from "@/lib/payment";
import { expireStaleOrders } from "@/lib/orders";


export const metadata = { title: "Đơn hàng của tôi" };

export default async function Page() {
  const me = await requireStudent("/don-hang");
  await expireStaleOrders(me.id);
  const { data } = await adminDb().from("orders").select("id, code, plan, plan_subjects, amount_vnd, status, created_at, tests(title), courses(title)").eq("user_id", me.id).order("created_at", { ascending: false });
  return (
    <div className="space-y-4">
      <h1 className="work-title">Đơn hàng</h1>
      {!data?.length && <p className="text-muted">Bạn chưa có đơn hàng nào.</p>}
      {data?.map((o) => (
        <Link key={o.id} href={`/thanh-toan/${o.id}`} className="card flex items-center justify-between hover:border-brand">
          <div><p className="font-semibold">{o.plan && isPaidPlan(o.plan) ? `${planLabel(o.plan, o.plan_subjects, (s) => SUBJECTS[s as Subject]?.split(" (")[0] ?? s)} · ${planDef(o.plan).durationLabel}` : (o.tests as unknown as { title: string } | null)?.title ?? (o.courses as unknown as { title: string } | null)?.title}</p><p className="text-sm text-muted">{o.code} · {new Date(o.created_at).toLocaleDateString("vi-VN")}</p></div>
          <div className="text-right"><p className="font-bold">{vnd(o.amount_vnd)}</p><p className="text-sm">{ORDER_STATUS[o.status as OrderStatus]?.label ?? o.status}</p></div>
        </Link>
      ))}
    </div>
  );
}
