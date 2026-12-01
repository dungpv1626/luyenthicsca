import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { SubjectPicker } from "@/components/SubjectPicker";
import { PageHeader } from "@/components/Section";
import { Icon } from "@/components/Icon";
import { getMe } from "@/lib/auth";
import { accessFrom, quotePurchase, type Quote } from "@/lib/plans";
import { paidPlanOrders } from "@/lib/entitlement";
import { PLANS, PLAN_SUBJECTS, VIP_DISCLAIMER, blockLowerPurchase, chargeOf, daysLeft, hasPaidAccess, planDef, type PaidPlan, type PlanDef } from "@/lib/plans";
import { SUBJECTS, money } from "@/lib/constants";
import { buyPlanAction } from "../order-actions";

export const metadata = {
  title: "Bảng giá các gói",
  description: "Bảng giá gói luyện thi CSCA: Miễn phí; Basic 1–3 môn từ 119.000đ; Premium cả 4 môn 699.000đ; VIP Full kèm tư vấn du học từ 1.490.000đ (giá khai trương). Giá đã bao gồm VAT.",
};

const subjectName = (s: string) => SUBJECTS[s as keyof typeof SUBJECTS]?.split(" (")[0] ?? s;
const SUBJECT_OPTIONS = PLAN_SUBJECTS.map((s) => ({ value: s, label: subjectName(s) }));

function Cta({ p, loggedIn, current, quote, blocked }: { p: PlanDef; loggedIn: boolean; current: boolean; quote?: Quote; blocked: boolean }) {
  if (p.key === "free") return loggedIn ? <span className="btn-outline w-full justify-center !cursor-default">Đang dùng</span> : <Link href="/dang-ky" className="btn-outline w-full justify-center">Đăng ký miễn phí</Link>;
  if (!loggedIn) return <Link href={`/dang-nhap?next=${encodeURIComponent(`/bang-gia#plan-${p.key}`)}`} className={`${p.featured ? "btn" : "btn-outline"} w-full justify-center`}>Đăng nhập để mua</Link>;
  if (blocked) return <span className="btn-outline w-full justify-center !cursor-default opacity-60">Thấp hơn gói đang dùng</span>;
  const label = quote?.type === "upgrade" ? `Nâng cấp lên ${p.name}` : current || quote?.type === "renew" ? `Gia hạn ${p.name}` : `Mua ${p.name}`, cls = `${p.featured ? "btn" : "btn-outline"} w-full justify-center`;
  return (
    <form action={buyPlanAction.bind(null, p.key)} className="space-y-2">
      {p.subjectCount ? <SubjectPicker planKey={p.key} count={p.subjectCount} options={SUBJECT_OPTIONS} label={label} className={cls} /> : <SubmitButton className={cls} pendingText="Đang tạo đơn…">{label}</SubmitButton>}
    </form>
  );
}

function Price({ p, quote }: { p: PlanDef; quote?: Quote }) {
  if (!p.priceVnd) return <><p className="mt-4 text-3xl font-black text-navy">Miễn phí</p><p className="text-xs text-muted">Không giới hạn thời gian</p></>;
  const sale = p.salePriceVnd && p.salePriceVnd < p.priceVnd;
  return (
    <div className="mt-4">
      {sale && <p className="text-sm text-muted"><span className="line-through">{money(p.priceVnd)}</span> <span className="chip ml-1 !bg-danger-bg !text-danger">Khai trương −{Math.round((1 - chargeOf(p) / p.priceVnd) * 100)}%</span></p>}
      <p className="text-3xl font-black text-navy">{money(chargeOf(p))}</p>
      <p className="text-xs text-muted">{p.durationLabel} · đã gồm VAT</p>
      {quote?.type === "upgrade" && <p className="mt-2 rounded-lg bg-success-bg p-2 text-sm text-success">Nâng cấp từ {planDef(quote.from!).name}: trừ <b>{money(quote.credit)}</b> giá trị còn lại, <b>chỉ trả {money(quote.payable)}</b>. Gói mới chạy đủ {p.durationLabel} từ lúc kích hoạt; gói cũ kết thúc khi đó.</p>}
    </div>
  );
}

const ERRORS: Record<string, string> = {
  subjects: "Gói Basic cần chọn đúng số môn của gói trước khi mua.",
  lower: "Bạn đang dùng gói hạng cao hơn còn hạn nên không mua được gói thấp hơn. Bạn có thể gia hạn hoặc nâng cấp gói đang dùng.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const me = await getMe();
  const orders = me ? await paidPlanOrders(me.id) : [];
  const acc = accessFrom(orders);
  const quotes = new Map(PLANS.filter((p) => p.key !== "free" && me).map((p) => [p.key, quotePurchase(orders, p.key as PaidPlan, [])]));
  const ownSubjects = Object.entries(acc.subjects);
  const groups = [PLANS.filter((p) => p.rank <= 3), PLANS.filter((p) => p.rank > 3)];
  return (
    <div className="space-y-6">
      <PageHeader en="Pricing" vi="Bảng giá các gói">Chọn gói theo số môn cần ôn và thời gian đến kỳ thi. Giá niêm yết bằng VNĐ, <b>đã bao gồm VAT</b>, không phát sinh phí ẩn; tổng tiền hiển thị trước khi thanh toán. Đang áp dụng <b>giá khai trương</b>.</PageHeader>
      {error && ERRORS[error] && <p role="alert" className="rounded-2xl bg-danger-bg p-4 text-sm font-medium text-danger">{ERRORS[error]}</p>}
      {me && hasPaidAccess(acc) && (
        <div className="rounded-2xl bg-success-bg p-4 text-sm font-medium text-success">
          <p>Gói đang dùng: <b>{planDef(acc.plan).name}</b>{acc.endsAt && <>, còn {daysLeft(acc.endsAt)} ngày (hết hạn {new Date(acc.endsAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })})</>}.</p>
          {!acc.fullUntil && ownSubjects.length > 0 && <p>Môn đã mở: {ownSubjects.map(([s, end]) => `${subjectName(s)} (còn ${daysLeft(end ?? null)} ngày)`).join(", ")}.</p>}
        </div>
      )}
      {groups.map((list, gi) => (
        <div key={gi} className={`grid gap-4 md:grid-cols-2 ${gi === 0 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          {list.map((p) => (
            <section key={p.key} id={`plan-${p.key}`} aria-labelledby={`plan-h-${p.key}`} className={`card flex scroll-mt-24 flex-col !p-5 ${p.featured ? "border-2 border-brand shadow-soft" : ""}`}>
              <p className="text-xs font-bold uppercase tracking-wider text-brand-text">{p.group} · {p.code}</p>
              <div className="flex items-center justify-between gap-2">
                <h2 id={`plan-h-${p.key}`} className="text-xl font-extrabold text-navy">{p.name}</h2>
                {p.featured && <span className="chip">Chọn nhiều</span>}
              </div>
              <p className="mt-1 text-sm text-muted">{p.tagline}</p>
              <Price p={p} quote={quotes.get(p.key)} />
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f.text} className={`flex items-start gap-2 ${f.on ? "text-slate-700" : "text-muted line-through"}`}>
                    <Icon name={f.on ? "check" : "x"} className={`mt-0.5 h-4 w-4 shrink-0 ${f.on ? "text-success" : "text-muted"}`} /><span>{f.text}</span>
                  </li>
                ))}
              </ul>
              {p.vip && <p className="mt-3 rounded-lg bg-mist p-2 text-xs text-slate-600">{VIP_DISCLAIMER}</p>}
              <div className="mt-5"><Cta p={p} loggedIn={!!me} current={!!me && acc.plan === p.key} quote={quotes.get(p.key)} blocked={!!me && p.key !== "free" && !!blockLowerPurchase(acc, p.key as PaidPlan)} /></div>
            </section>
          ))}
        </div>
      ))}
      <p className="text-xs text-muted">Trước khi thanh toán, vui lòng đọc <Link href="/dieu-khoan-su-dung" className="font-semibold text-brand-text hover:underline">Điều khoản sử dụng</Link>, <Link href="/chinh-sach-hoan-tien" className="font-semibold text-brand-text hover:underline">Chính sách hoàn tiền</Link> và <Link href="/chinh-sach-bao-mat" className="font-semibold text-brand-text hover:underline">Chính sách bảo mật</Link>.</p>
      <div className="card !p-5 text-sm text-slate-600">
        <h2 className="font-extrabold text-navy">Câu hỏi thường gặp</h2>
        <dl className="mt-3 space-y-3">
          <div><dt className="font-semibold text-ink">Thanh toán thế nào?</dt><dd>Chuyển khoản ngân hàng qua mã VietQR (đã có sẵn số tiền và mã đơn) tới tài khoản của Công ty TNHH NovaPath Global (MBBANK). Gói được kích hoạt tự động khi nhận được tiền, chậm nhất 24 giờ nếu cần xác nhận thủ công. Xem <Link href="/chinh-sach-thanh-toan" className="font-semibold text-brand-text hover:underline">Chính sách thanh toán</Link>.</dd></div>
          <div><dt className="font-semibold text-ink">Gói có hiệu lực bao lâu?</dt><dd>Tính từ lúc kích hoạt: Basic và Premium 90 ngày, VIP Full 6 tháng 180 ngày, VIP Full 12 tháng 365 ngày (mỗi ngày 24 giờ, theo giờ Việt Nam). Mua lại đúng gói đang dùng khi còn hạn thì thời gian được <b>cộng nối</b> sau ngày hết hạn hiện tại.</dd></div>
          <div><dt className="font-semibold text-ink">Các gói khác nhau thế nào?</dt><dd><b>Basic</b> mở toàn bộ đề luyện (cấp 1–4) và đề mô phỏng của 1, 2 hoặc 3 môn bạn chọn trong Toán, Vật lý, Hóa học, Tiếng Trung chuyên ngành. <b>Premium</b> mở tất cả đề của cả 4 môn, kể cả đề tổng hợp. <b>VIP Full</b> gồm mọi quyền lợi Premium, thêm hỗ trợ học tập trực tiếp và tư vấn hồ sơ du học Trung Quốc.</dd></div>
          <div><dt className="font-semibold text-ink">Nâng cấp lên gói cao hơn thế nào?</dt><dd>Bấm <b>Nâng cấp</b> ở gói muốn lên: hệ thống tự trừ giá trị còn lại của gói đang dùng (số tiền đã trả × số ngày còn lại / tổng số ngày), bạn chỉ trả phần chênh lệch (tối thiểu 10.000đ). Gói mới chạy đủ thời hạn từ lúc kích hoạt, gói cũ kết thúc khi đó. Không bán gói hạng thấp hơn khi gói hạng cao hơn của bạn còn hạn.</dd></div>
          <div><dt className="font-semibold text-ink">Số lượt hỏi Gia sư AI tính thế nào?</dt><dd>Mỗi câu hỏi là một lượt: Miễn phí 3, Basic 10, Premium 30, VIP 100 lượt mỗi ngày. Số lượt được làm mới lúc 00:00 giờ Việt Nam.</dd></div>
          <div><dt className="font-semibold text-ink">Có được hoàn tiền không?</dt><dd>Hoàn 100% nếu yêu cầu trong 07 ngày kể từ ngày thanh toán và chưa sử dụng dịch vụ, hoặc khi thanh toán trùng, lỗi hệ thống. Chi tiết tại <Link href="/chinh-sach-hoan-tien" className="font-semibold text-brand-text hover:underline">Chính sách chấm dứt dịch vụ và hoàn tiền</Link>.</dd></div>
        </dl>
      </div>
    </div>
  );
}
