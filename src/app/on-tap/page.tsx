import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { PageHeader } from "@/components/Section";
import { SubmitButton } from "@/components/SubmitButton";
import { reviewSummary, REVIEW_BATCH } from "@/lib/srs-data";
import { flashDueCount } from "@/lib/flashcard-data";
import { DEFAULT_RETENTION } from "@/lib/srs";
import { startReviewAction } from "../exam-actions";

export const metadata = { title: "Ôn tập ngắt quãng" };

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function Page({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  const me = await requireStudent("/on-tap");
  const { empty } = await searchParams;
  const [s, flash] = await Promise.all([reviewSummary(me.id), flashDueCount(me.id)]);
  const now = new Date();
  const max = Math.max(1, ...s.week);
  const nextDue = s.nextDue ? new Date(s.nextDue).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit" }) : null;

  return (
    <div className="space-y-6">
      <PageHeader en="Spaced Repetition" vi="Ôn tập ngắt quãng">
        Câu nào bạn hay quên sẽ gặp lại sớm, câu đã vững thì giãn ra vài tuần. Lịch ôn tự tính sau mỗi bài làm (đúng hay sai, nhanh hay chậm),
        để bạn nhớ khoảng {Math.round(DEFAULT_RETENTION * 100)}% kiến thức với ít lượt ôn nhất. Ôn tập miễn phí ở mọi gói và không tính vào giới hạn luyện tập.
      </PageHeader>

      {!s.ready ? (
        <p role="status" className="card text-sm text-slate-600">Tính năng ôn tập đang được chuẩn bị, bạn quay lại sau ít phút nhé.</p>
      ) : (
        <>
          {empty && <p role="status" className="rounded-xl bg-success-bg p-3 text-sm font-medium text-emerald-800">Bạn đã ôn hết câu đến hạn. Quay lại khi có câu mới đến hạn nhé.</p>}
          <section className="card flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="eyebrow">Hôm nay</p>
              <p className="mt-1 text-4xl font-black text-navy">{s.due} <span className="text-lg font-bold text-muted">câu đến hạn</span></p>
              <p className="mt-1 text-sm text-slate-600">
                {s.due > 0 ? `Mỗi buổi tối đa ${REVIEW_BATCH} câu, khoảng ${Math.ceil(Math.min(s.due, REVIEW_BATCH) * 1.5)} phút.` : s.total ? `Lần ôn tiếp theo: ${nextDue ?? "chưa có"}.` : "Làm bài thi thử hoặc luyện tập để bắt đầu có câu cần ôn."}
                {s.reviewedToday > 0 && ` Hôm nay bạn đã ôn ${s.reviewedToday} câu.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl bg-warning-bg px-4 py-2 text-center"><p className="text-2xl font-black text-amber-700">🔥 {s.streak}</p><p className="text-xs font-semibold text-amber-800">ngày liên tục</p></div>
              {s.due > 0 ? <form action={startReviewAction}><SubmitButton className="btn btn-lg" pendingText="Đang mở…">Ôn ngay {Math.min(s.due, REVIEW_BATCH)} câu</SubmitButton></form>
                : <Link href={s.total ? "/luyen-tap" : "/quick-test"} className="btn-outline">{s.total ? "Luyện thêm câu mới" : "Làm Quick Test"}</Link>}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <section className="card" aria-labelledby="week">
              <h2 id="week" className="font-bold">Số câu đến hạn 7 ngày tới</h2>
              <div className="mt-4 flex h-40 items-end gap-2" role="img" aria-label={`Số câu đến hạn: ${s.week.join(", ")}`}>
                {s.week.map((n, i) => {
                  const d = new Date(now.getTime() + i * 86_400_000);
                  return (
                    <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                      <span className="text-xs font-bold text-ink">{n}</span>
                      <span className={`w-full rounded-t-md ${i === 0 ? "bg-brand" : "bg-sky-300"}`} style={{ height: `${Math.max(4, (n / max) * 75)}%` }} />
                      <span className="text-xs text-muted">{i === 0 ? "Nay" : WEEKDAY[EN_DAYS.indexOf(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Ho_Chi_Minh", weekday: "short" }).format(d))]}</span>
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="card">
              <h2 className="font-bold">Cách hoạt động</h2>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                <li><b>Sai</b> → gặp lại sau khoảng 1 ngày.</li>
                <li><b>Đúng nhưng chậm</b> → gặp lại sớm hơn một chút.</li>
                <li><b>Đúng, nhanh</b> → giãn ra vài ngày đến vài tuần, càng nhớ càng giãn.</li>
                <li>Mỗi câu chỉ tính một lần mỗi ngày. Câu đã nhớ vững tối đa 90 ngày mới gặp lại.</li>
              </ul>
              <p className="mt-3 text-xs text-muted">Đang theo dõi {s.total} câu bạn đã làm.</p>
            </section>
          </div>
          <div>
            <Link href="/the-ghi-nho" className="card card-hover flex flex-wrap items-center justify-between gap-3">
              <span><b className="text-navy">🃏 Thẻ ghi nhớ</b><span className="block text-sm text-slate-600">Học thuộc từ vựng tiếng Trung chuyên ngành và công thức Toán, Lý, Hóa bằng thẻ lật.{flash > 0 && ` ${flash} thẻ đến hạn.`}</span></span>
              <span className="btn-outline">Mở thẻ ghi nhớ</span>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
