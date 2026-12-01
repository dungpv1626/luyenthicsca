import { adminDb } from "./supabase/admin";
import { paidPlanOrders } from "./entitlement";
import { vipState, type VipState } from "./vip";

/** Trạng thái VIP và định mức buổi tư vấn của một học viên (đơn VIP + buổi đã dùng). */
export async function getVipState(userId: string): Promise<VipState> {
  const [orders, { data: usage }] = await Promise.all([
    paidPlanOrders(userId),
    adminDb().from("vip_sessions").select("kind, used_at").eq("user_id", userId),
  ]);
  return vipState(orders, usage ?? []);
}
