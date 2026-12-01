"use server";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { expireStaleOrders, newOrderCode } from "@/lib/orders";
import { blockLowerPurchase, chargeOf, planDef, isPaidPlan, pickSubjects } from "@/lib/plans";
import { getAccess } from "@/lib/entitlement";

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

/** Mua gói theo Chính sách giá (BRD 7.2, 7.3). Gói Basic gửi các môn đã chọn trong ô "subjects" (đúng số môn của gói).
 *  Giá lấy từ PLANS ở server (giá khai trương nếu đang áp dụng), không tin giá từ trình duyệt.
 *  Chặn mua gói hạng thấp hơn khi gói hạng cao hơn còn hạn (BRD 10.2). */
export async function buyPlanAction(plan: string, fd?: FormData) {
  const me = await requireMe("/bang-gia");
  if (!isPaidPlan(plan) || !planDef(plan).forSale) redirect("/bang-gia");
  const subjects = pickSubjects(plan, fd?.getAll("subjects") ?? []);
  if (!subjects) redirect(`/bang-gia?error=subjects&plan=${plan}#plan-${plan}`);
  if (blockLowerPurchase(await getAccess(me.id), plan)) redirect(`/bang-gia?error=lower&plan=${plan}#plan-${plan}`);
  const def = planDef(plan), planSubjects = subjects!.length ? subjects : null;
  const db = adminDb();
  await expireStaleOrders(me.id); // đơn chờ quá hạn không được dùng lại
  // Đơn chờ thanh toán cùng gói, cùng môn thì dùng lại (tránh tạo nhiều đơn khi bấm nhiều lần)
  const { data: pend } = await db.from("orders").select("id, plan_subjects, amount_vnd").eq("user_id", me.id).eq("plan", plan).eq("status", "pending").order("created_at", { ascending: false }).limit(5);
  const same = (pend ?? []).find((o) => (o.plan_subjects ?? []).join(",") === (planSubjects ?? []).join(",") && o.amount_vnd === chargeOf(def));
  if (same) redirect(`/thanh-toan/${same.id}`);
  const { data, error } = await db.from("orders").insert({ code: newOrderCode(), user_id: me.id, plan, plan_subjects: planSubjects, amount_vnd: chargeOf(def), list_price_vnd: def.priceVnd }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/thanh-toan/${data.id}`);
}
