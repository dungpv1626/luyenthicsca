// Gói dịch vụ theo BRD v1.1 (mục 4, 5, 10, 11) và Chính sách giá (content/policies, trang /chinh-sach-gia). File thuần để test được.
// Giá, thời hạn PHẢI khớp chính sách đã công bố và tờ khai với Bộ Công Thương; đổi ở đây thì đổi cả hai nơi đó (policies.test.ts kiểm tra).
export type PlanKey = "free" | "b1" | "b2" | "b3" | "p1" | "v1" | "v2";
export type PaidPlan = Exclude<PlanKey, "free">;
export type PlanSubject = "math" | "physics" | "chemistry" | "chinese";

/** Phạm vi mở đề trả phí: subject = mọi cấp và đề mô phỏng của các môn chọn khi mua (không gồm đề tổng hợp nhiều môn); full = mọi đề. */
export type Tier = "none" | "subject" | "full";

export type PlanDef = {
  key: PlanKey; code: string; rank: number; name: string; group: "FREE" | "BASIC" | "PREMIUM" | "VIP";
  /** Giá niêm yết và giá khai trương (nếu đang áp dụng). Số tiền phải trả = giá khai trương nếu có, ngược lại giá niêm yết. */
  priceVnd: number; salePriceVnd?: number;
  /** Thời hạn tính bằng ngày (hết hạn = thời điểm kích hoạt + số ngày × 24 giờ); 0 = không giới hạn. */
  days: number; durationLabel: string;
  /** Số môn học viên tự chọn (gói Basic). */
  subjectCount?: number;
  tagline: string;
  tutorPerDay: number;          // lượt hỏi Gia sư AI mỗi ngày (BRD 11.1)
  tier: Tier;
  vip?: boolean;
  forSale: boolean;
  featured?: boolean;
  features: { text: string; on: boolean }[];
};

const ZALO = "0705 537 538";
const basic = (n: 1 | 2 | 3, price: number, sale: number): PlanDef => ({
  key: `b${n}` as PaidPlan, code: `B${n}`, rank: n, name: `Basic ${n} môn`, group: "BASIC", priceVnd: price, salePriceVnd: sale, days: 90, durationLabel: "90 ngày", subjectCount: n,
  tagline: n === 1 ? "Học sâu một môn đến đề thi thật" : `Tự chọn ${n} môn cần ôn`, tutorPerDay: 10, tier: "subject", forSale: true,
  features: [
    { text: `Đề luyện cấp 1–4 và đề mô phỏng của ${n} môn tự chọn`, on: true },
    { text: `Luyện tập không giới hạn, mọi độ khó ở ${n} môn đã chọn`, on: true },
    { text: "Gia sư AI: 10 lượt mỗi ngày", on: true },
    { text: "Hiệu lực 90 ngày", on: true },
    { text: n === 3 ? "Môn còn lại và đề tổng hợp nhiều môn" : "Các môn khác và đề tổng hợp nhiều môn", on: false },
  ],
});

export const PLANS: PlanDef[] = [
  { key: "free", code: "FREE", rank: 0, name: "Miễn phí", group: "FREE", priceVnd: 0, days: 0, durationLabel: "Không giới hạn", tagline: "Làm quen và thử sức", tutorPerDay: 3, tier: "none", forSale: false,
    features: [
      { text: "Quick Test; luyện tập 30 câu mỗi ngày (câu Dễ và Trung bình)", on: true },
      { text: "Đề miễn phí (cấp 1 Nền tảng, một số đề mô phỏng)", on: true },
      { text: "Gia sư AI: 3 lượt mỗi ngày", on: true },
      { text: "Đề trả phí theo môn và đề mô phỏng thi thật", on: false },
    ] },
  basic(1, 149000, 119000),
  basic(2, 249000, 199000),
  basic(3, 349000, 299000),
  { key: "p1", code: "P1", rank: 4, name: "Premium", group: "PREMIUM", priceVnd: 899000, salePriceVnd: 699000, days: 90, durationLabel: "90 ngày", tagline: "Luyện toàn diện cả 4 môn", tutorPerDay: 30, tier: "full", forSale: true, featured: true,
    features: [
      { text: "Toàn bộ đề luyện cấp 1–4 của cả 4 môn và đề tổng hợp", on: true },
      { text: "Toàn bộ đề mô phỏng thi thật", on: true },
      { text: "Luyện tập không giới hạn, mọi độ khó, cả 4 môn", on: true },
      { text: "Gia sư AI: 30 lượt mỗi ngày", on: true },
      { text: "Hiệu lực 90 ngày", on: true },
      { text: "Hỗ trợ học tập và tư vấn du học trực tiếp", on: false },
    ] },
  { key: "v1", code: "V1", rank: 5, name: "VIP Full 6 tháng", group: "VIP", priceVnd: 1900000, salePriceVnd: 1490000, days: 180, durationLabel: "180 ngày", tagline: "Đồng hành ôn thi và hồ sơ du học", tutorPerDay: 100, tier: "full", vip: true, forSale: true,
    features: [
      { text: "Mọi quyền lợi Premium trong 180 ngày", on: true },
      { text: "Gia sư AI: 100 lượt mỗi ngày", on: true },
      { text: `Hỗ trợ học tập trực tiếp, ưu tiên qua Zalo ${ZALO}`, on: true },
      { text: "Tư vấn lộ trình học 2 buổi, định hướng du học 1 buổi", on: true },
      { text: "Rà soát hồ sơ du học ban đầu 1 lần", on: true },
    ] },
  { key: "v2", code: "V2", rank: 6, name: "VIP Full 12 tháng", group: "VIP", priceVnd: 2900000, salePriceVnd: 2290000, days: 365, durationLabel: "365 ngày", tagline: "Đồng hành cả năm, nhiều buổi tư vấn hơn", tutorPerDay: 100, tier: "full", vip: true, forSale: true,
    features: [
      { text: "Mọi quyền lợi Premium trong 365 ngày", on: true },
      { text: "Gia sư AI: 100 lượt mỗi ngày", on: true },
      { text: `Hỗ trợ học tập trực tiếp, ưu tiên qua Zalo ${ZALO}`, on: true },
      { text: "Tư vấn lộ trình học 4 buổi, định hướng du học 2 buổi", on: true },
      { text: "Rà soát hồ sơ du học ban đầu 1 lần", on: true },
    ] },
];

/** Ghi chú bắt buộc ở trang mua VIP (BRD 12.1). */
export const VIP_DISCLAIMER = "Tư vấn hồ sơ du học là hỗ trợ và hướng dẫn, không cam kết được nhận học bổng, trúng tuyển hay được cấp thị thực. Mỗi buổi tư vấn 30–45 phút, đặt lịch tại trang Hỗ trợ VIP (hoặc Zalo); buổi chưa dùng hết hạn cùng gói.";

export const planDef = (k: PlanKey) => PLANS.find((p) => p.key === k)!;
/** Số tiền phải trả khi mua lúc này (giá khai trương nếu đang áp dụng). */
export const chargeOf = (p: PlanDef) => p.salePriceVnd ?? p.priceVnd;
export const rank = (k: PlanKey) => planDef(k).rank;
export const isPaidPlan = (k: unknown): k is PaidPlan => typeof k === "string" && k !== "free" && PLANS.some((p) => p.key === k);
export const PLAN_SUBJECTS: PlanSubject[] = ["math", "physics", "chemistry", "chinese"];
export const isPlanSubject = (s: unknown): s is PlanSubject => typeof s === "string" && (PLAN_SUBJECTS as string[]).includes(s);

/** Môn chọn cho gói Basic: đúng số môn của gói, không trùng, chỉ trong danh mục; sắp theo thứ tự danh mục. null nếu không hợp lệ. */
export function pickSubjects(plan: PlanKey, raw: unknown[]): PlanSubject[] | null {
  const n = planDef(plan).subjectCount;
  if (!n) return raw.length ? null : [];
  const set = new Set(raw.filter(isPlanSubject));
  if (set.size !== raw.length || set.size !== n) return null;
  return PLAN_SUBJECTS.filter((s) => set.has(s));
}

export const planLabel = (k: PlanKey, subjects?: string[] | null, subjectName?: (s: string) => string) =>
  `${planDef(k).name}${subjects?.length ? ` (${subjects.map((s) => (subjectName ? subjectName(s) : s)).join(", ")})` : ""}`;

/** Đơn mua gói. id / amount_vnd dùng để tính quy đổi khi nâng cấp; ended_at = gói kết thúc sớm vì đã nâng cấp lên gói khác. */
export type PlanOrder = { id?: string; plan: string | null; plan_subjects?: string[] | null; status: string; paid_at: string | null; amount_vnd?: number | null; ended_at?: string | null };
export type Access = {
  /** Gói hạng cao nhất đang hiệu lực (để hiển thị) và thời điểm hết hạn của nó. */
  plan: PlanKey; endsAt: string | null;
  /** Hạn mở mọi đề (Premium, VIP), null = không có. */
  fullUntil: string | null;
  /** Hạn mở đề theo từng môn (Basic). */
  subjects: Partial<Record<PlanSubject, string>>;
  /** Hạn quyền hỗ trợ VIP. */
  vipUntil: string | null;
  tutorPerDay: number;
};

/** Một kỳ sử dụng của đơn đã thanh toán, sau khi cộng nối: mua lại đúng gói (cùng các môn) khi còn hạn thì kỳ mới bắt đầu ở cuối kỳ cũ (BRD 10.2).
 *  Đơn đã bị thay bằng gói cao hơn (ended_at) kết thúc tại thời điểm đó. */
export type Period = { plan: PaidPlan; subjects: PlanSubject[]; start: Date; end: Date; orderId?: string; amount: number };
export function periodsFrom(orders: PlanOrder[]): Period[] {
  const paid = orders.filter((o) => o.status === "paid" && o.paid_at && isPaidPlan(o.plan)).sort((a, b) => Date.parse(a.paid_at!) - Date.parse(b.paid_at!));
  const lastEnd = new Map<string, number>(), out: Period[] = [];
  for (const o of paid) {
    const plan = o.plan as PaidPlan, subjects = PLAN_SUBJECTS.filter((s) => o.plan_subjects?.includes(s));
    const key = `${plan}:${subjects.join(",")}`;
    const start = Math.max(Date.parse(o.paid_at!), lastEnd.get(key) ?? 0);
    let end = start + planDef(plan).days * 86400000;
    if (o.ended_at) end = Math.max(start, Math.min(end, Date.parse(o.ended_at)));
    lastEnd.set(key, end);
    out.push({ plan, subjects, start: new Date(start), end: new Date(end), orderId: o.id, amount: Math.max(0, o.amount_vnd ?? 0) });
  }
  return out;
}

/** Quyền truy cập suy ra từ các đơn đã thanh toán còn hạn. Đơn chưa thanh toán, đã hoàn tiền hoặc hết hạn không tính.
 *  Kỳ cộng nối nối tiếp ngay sau kỳ đang dùng được tính liền mạch (hạn hiển thị = cuối chuỗi). */
export function accessFrom(orders: PlanOrder[], now = new Date()): Access {
  const a: Access = { plan: "free", endsAt: null, fullUntil: null, subjects: {}, vipUntil: null, tutorPerDay: planDef("free").tutorPerDay };
  const later = (x: string | null | undefined, y: string) => (!x || y > x ? y : x);
  const chainEnd = new Map<string, number>(); // gói + môn → cuối chuỗi kỳ đang hiệu lực
  for (const p of periodsFrom(orders)) {
    const key = `${p.plan}:${p.subjects.join(",")}`, t = now.getTime();
    const active = p.start.getTime() <= t && p.end.getTime() > t;
    const continues = p.start.getTime() > t && chainEnd.get(key) === p.start.getTime();
    if (!active && !continues) continue;
    chainEnd.set(key, p.end.getTime());
    const iso = p.end.toISOString(), def = planDef(p.plan);
    if (def.tier === "full") a.fullUntil = later(a.fullUntil, iso);
    else for (const s of p.subjects) a.subjects[s] = later(a.subjects[s], iso);
    if (def.vip) a.vipUntil = later(a.vipUntil, iso);
    a.tutorPerDay = Math.max(a.tutorPerDay, def.tutorPerDay);
    if (def.rank > rank(a.plan)) { a.plan = p.plan; a.endsAt = iso; }
    else if (p.plan === a.plan) a.endsAt = later(a.endsAt, iso);
  }
  return a;
}

export type PaidTest = { scope?: string | null; subject?: string | null; level?: number | null; sim?: boolean | null };

/**
 * Đề trả phí mở được không:
 * - Premium / VIP: mọi đề.
 * - Basic: mọi đề một môn (mọi cấp, kể cả đề mô phỏng) của các môn đã chọn; không mở đề tổng hợp nhiều môn.
 */
export function canOpenPaidTest(a: Access, t: PaidTest) {
  if (a.fullUntil) return true;
  return t.scope === "subject" && isPlanSubject(t.subject) && !!a.subjects[t.subject];
}

/** Có gói trả phí nào đang hiệu lực không (để hiển thị trạng thái). */
export const hasPaidAccess = (a: Access) => !!(a.fullUntil || Object.keys(a.subjects).length);

export const daysLeft = (endsAt: string | null, now = new Date()) => (endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - now.getTime()) / 86400000)) : 0);

/** Các gói mở được một đề trả phí (để gợi ý ở đề đang khóa); suy ra từ canOpenPaidTest nên luôn khớp quy tắc thật. */
export function plansThatOpen(t: PaidTest): PaidPlan[] {
  const at = new Date().toISOString();
  return PLANS.filter((p): p is PlanDef & { key: PaidPlan } => p.key !== "free" && p.forSale)
    .filter((p) => canOpenPaidTest(accessFrom([{ plan: p.key, plan_subjects: isPlanSubject(t.subject) ? [t.subject, ...PLAN_SUBJECTS.filter((s) => s !== t.subject)].slice(0, p.subjectCount ?? 0) : [], status: "paid", paid_at: at }]), t))
    .map((p) => p.key);
}

/**
 * Chặn mua gói hạng thấp hơn khi gói hạng cao hơn còn hạn (BRD 10.2). Trả về lý do chặn hoặc null.
 * Mua lại đúng gói đang dùng (gia hạn) hoặc gói hạng cao hơn luôn được phép.
 */
export function blockLowerPurchase(a: Access, plan: PaidPlan): string | null {
  if (a.plan === "free" || rank(plan) >= rank(a.plan)) return null;
  return `Bạn đang dùng gói ${planDef(a.plan).name} (hạng cao hơn) còn hạn, nên không mua được gói ${planDef(plan).name}. Bạn có thể gia hạn hoặc nâng cấp gói đang dùng.`;
}

// ---------- Nâng cấp gói (BRD 10.3) ----------
/** Số tiền tối thiểu của đơn nâng cấp (BRD 10.3, đề xuất). */
export const MIN_UPGRADE_VND = 10000;
export type Quote = {
  type: "new" | "renew" | "upgrade";
  /** Giá gói mới lúc này (giá khai trương nếu đang áp dụng). */
  price: number;
  /** Giá trị còn lại quy đổi từ các gói cũ (chỉ khi nâng cấp). */
  credit: number;
  /** Số tiền phải trả. */
  payable: number;
  /** Các đơn gói cũ sẽ kết thúc ngay khi đơn nâng cấp được kích hoạt. */
  endOrders: string[];
  /** Gói cũ được quy đổi (để hiển thị). */
  from: PaidPlan | null;
};

/**
 * Báo giá khi mua `plan`:
 * - đúng gói đang dùng (cùng môn với Basic) → gia hạn cộng nối, trả đủ giá;
 * - đang có gói hạng thấp hơn còn hạn → nâng cấp: trừ giá trị còn lại của mọi kỳ còn lại (kể cả kỳ cộng nối chưa tới) của các gói hạng thấp hơn
 *   = số tiền thực trả × số ngày còn lại (làm tròn xuống) / tổng số ngày; gói tặng (0đ) không quy đổi.
 *   Phải trả = giá gói mới − giá trị còn lại, làm tròn lên bội 1.000đ, tối thiểu MIN_UPGRADE_VND. Gói mới chạy đủ thời hạn từ lúc kích hoạt.
 * Gói hạng thấp hơn khi đang có gói hạng cao hơn bị chặn riêng (blockLowerPurchase).
 */
export function quotePurchase(orders: PlanOrder[], plan: PaidPlan, subjects: PlanSubject[] = [], now = new Date(), price = chargeOf(planDef(plan))): Quote {
  const t = now.getTime(), DAY = 86400000;
  const live = periodsFrom(orders).filter((p) => p.end.getTime() > t);
  const sameKey = (p: Period) => p.plan === plan && p.subjects.join(",") === PLAN_SUBJECTS.filter((s) => subjects.includes(s)).join(",");
  const base: Quote = { type: live.some(sameKey) ? "renew" : "new", price, credit: 0, payable: price, endOrders: [], from: null };
  const lower = live.filter((p) => rank(p.plan) < rank(plan));
  if (!lower.length) return base;
  let credit = 0;
  for (const p of lower) {
    const total = planDef(p.plan).days;
    const left = Math.min(total, Math.floor((p.end.getTime() - Math.max(t, p.start.getTime())) / DAY));
    if (p.amount > 0 && left > 0) credit += Math.floor((p.amount * left) / total);
  }
  const from = lower.reduce((a, p) => (rank(p.plan) > rank(a) ? p.plan : a), lower[0].plan);
  const payable = Math.max(MIN_UPGRADE_VND, Math.ceil((price - credit) / 1000) * 1000);
  return { type: "upgrade", price, credit, payable, endOrders: [...new Set(lower.map((p) => p.orderId).filter((x): x is string => !!x))], from };
}
