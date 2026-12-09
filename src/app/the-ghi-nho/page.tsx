import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { PageHeader } from "@/components/Section";
import { DECKS, NEW_PER_DAY } from "@/lib/flashcards";
import { deckStats } from "@/lib/flashcard-data";

export const metadata = { title: "Thẻ ghi nhớ" };

export default async function Page() {
  const me = await requireStudent("/the-ghi-nho");
  const { ready, decks, newLeft } = await deckStats(me.id);
  const by = new Map(decks.map((d) => [d.key, d]));
  const shown = DECKS.filter((d) => (by.get(d.key)?.total ?? 0) > 0);

  return (
    <div className="space-y-6">
      <PageHeader en="Flashcards" vi="Thẻ ghi nhớ">
        Học thuộc từ vựng tiếng Trung chuyên ngành và công thức Toán, Lý, Hóa bằng thẻ lật. Nhìn mặt trước, tự nhớ, lật thẻ rồi chấm mình nhớ thế nào:
        thẻ khó gặp lại sớm, thẻ dễ giãn ra vài tuần. Mỗi ngày tối đa {NEW_PER_DAY} thẻ mới. Miễn phí ở mọi gói.
      </PageHeader>
      {!ready ? <p role="status" className="card text-sm text-slate-600">Thẻ ghi nhớ đang được chuẩn bị, bạn quay lại sau nhé.</p>
        : !shown.length ? <p role="status" className="card text-sm text-slate-600">Bộ thẻ đang được giáo viên soạn và duyệt. Trong lúc chờ, bạn có thể <Link href="/on-tap" className="font-semibold text-brand-text hover:underline">ôn câu trắc nghiệm đến hạn</Link>.</p>
        : (
          <>
            <p className="text-sm text-muted">Hôm nay còn mở được <b className="text-ink">{newLeft}</b> thẻ mới.</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((d) => {
                const s = by.get(d.key)!;
                const pct = Math.round((s.learned / s.total) * 100);
                return (
                  <Link key={d.key} href={`/the-ghi-nho/${d.key}`} className="card card-hover group flex flex-col gap-3">
                    <div className="flex items-center gap-3"><span className="text-3xl" aria-hidden="true">{d.icon}</span><div><h2 className="font-extrabold text-navy">{d.name}</h2><p className="text-xs text-muted">{s.total} thẻ</p></div></div>
                    <p className="text-sm text-slate-600">{d.desc}</p>
                    <div className="mt-auto">
                      <div className="flex gap-3 text-sm font-bold"><span className="text-brand-text">{s.due} đến hạn</span><span className="text-emerald-700">{Math.min(s.fresh, newLeft)} mới</span></div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={`Đã học ${pct}%`}><span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                      <p className="mt-1 text-xs text-muted">Đã học {s.learned}/{s.total}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
    </div>
  );
}
