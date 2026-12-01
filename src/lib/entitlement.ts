import { adminDb } from "./supabase/admin";
import { accessFrom, type Access, type PlanOrder } from "./plans";

/** Quyền của học viên suy ra từ các đơn mua gói đã thanh toán (xem migration 0021). */
export async function getAccess(userId: string | undefined): Promise<Access> {
  if (!userId) return accessFrom([]);
  return accessFrom(await paidPlanOrders(userId));
}

/** Các đơn gói đã thanh toán của học viên (đủ cột để tính quyền và báo giá nâng cấp). */
export async function paidPlanOrders(userId: string): Promise<PlanOrder[]> {
  const { data } = await adminDb().from("orders").select("id, plan, plan_subjects, status, paid_at, amount_vnd, ended_at").eq("user_id", userId).not("plan", "is", null).eq("status", "paid");
  return data ?? [];
}
