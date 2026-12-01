"use server";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { changeOrderStatus, expireStaleOrders, newOrderCode } from "@/lib/orders";
import { accessFrom, blockLowerPurchase, planDef, isPaidPlan, pickSubjects, quotePurchase } from "@/lib/plans";
import { paidPlanOrders } from "@/lib/entitlement";

export async function buyTestAction(testId: string) {
  const me = await requireMe(`/thi-thu/${testId}`);
  const db = adminDb();
  const { data: test } = await db.from("tests").select("id, price_vnd").eq("id", testId).eq("is_published", true).single();
  if (!test || test.price_vnd === 0) redirect(`/thi-thu/${testId}`);

  const { data: existing } = await db.from("orders").select("id").eq("user_id", me.id).eq("test_id", testId).eq("status", "pending").limit(1);
  if (existing?.[0]) redirect(`/thanh-toan/${existing[0].id}`);

  const { data, error } = await db.from("orders").insert({ code: newOrderCode(), user_id: me.id, test_id: testId, amount_vnd: test.price_vnd }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/thanh-toan/${data.id}`);
}

/** Mua gói theo Chính sách giá (BRD 7.2, 7.3, 10.2, 10.3). Gói Basic gửi các môn đã chọn trong ô "subjects" (đúng số môn của gói).
 *  Giá lấy ở server (giá khai trương nếu đang áp dụng), không tin giá từ trình duyệt. Chặn mua gói hạng thấp hơn khi gói hạng cao còn hạn.
 *  Đang có gói hạng thấp hơn → đơn nâng cấp: trừ giá trị còn lại (quotePurchase); gói cũ kết thúc khi đơn được kích hoạt (markOrderPaid). */
export async function buyPlanAction(plan: string, fd?: FormData) {
  const me = await requireMe("/bang-gia");
  if (!isPaidPlan(plan) || !planDef(plan).forSale) redirect("/bang-gia");
  const subjects = pickSubjects(plan, fd?.getAll("subjects") ?? []);
  if (!subjects) redirect(`/bang-gia?error=subjects&plan=${plan}#plan-${plan}`);
  const orders = await paidPlanOrders(me.id);
  if (blockLowerPurchase(accessFrom(orders), plan)) redirect(`/bang-gia?error=lower&plan=${plan}#plan-${plan}`);
  const def = planDef(plan), planSubjects = subjects!.length ? subjects! : null;
  const q = quotePurchase(orders, plan, subjects!);
  const db = adminDb();
  await expireStaleOrders(me.id); // đơn chờ quá hạn không được dùng lại
  // Đơn chờ thanh toán cùng gói, cùng môn, cùng số tiền thì dùng lại (tránh tạo nhiều đơn khi bấm nhiều lần)
  const { data: pend } = await db.from("orders").select("id, plan_subjects, amount_vnd").eq("user_id", me.id).eq("plan", plan).eq("status", "pending").order("created_at", { ascending: false }).limit(5);
  const same = (pend ?? []).find((o) => (o.plan_subjects ?? []).join(",") === (planSubjects ?? []).join(",") && o.amount_vnd === q.payable);
  if (same) redirect(`/thanh-toan/${same.id}`);
  // Chỉ giữ một đơn nâng cấp chưa thanh toán: tránh trả hai đơn cùng trừ một gói cũ
  if (q.type === "upgrade") {
    const { data: olds } = await db.from("orders").select("id").eq("user_id", me.id).eq("order_type", "upgrade").in("status", ["pending", "expired"]);
    for (const o of olds ?? []) await changeOrderStatus({ id: o.id }, ["pending", "expired"], "cancelled", { actor: me.id, note: "Học viên tạo đơn nâng cấp khác" });
  }
  const { data, error } = await db.from("orders").insert({
    code: newOrderCode(), user_id: me.id, plan, plan_subjects: planSubjects, amount_vnd: q.payable, list_price_vnd: def.priceVnd,
    order_type: q.type, credit_vnd: q.credit, credit_from: q.endOrders.length ? q.endOrders : null,
  }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/thanh-toan/${data.id}`);
}
