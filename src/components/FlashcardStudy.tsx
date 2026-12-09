"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Rich } from "@/components/Rich";
import { rateFlashcardAction } from "@/app/flashcard-actions";
import { RATINGS, fmtDays } from "@/lib/flashcards";
import type { StudyCard } from "@/lib/flashcard-data";
import type { Rating } from "@/lib/srs";

const TONE: Record<string, string> = {
  danger: "border-red-300 bg-danger-bg text-danger hover:bg-red-100",
  warning: "border-amber-300 bg-warning-bg text-amber-800 hover:bg-amber-100",
  success: "border-emerald-300 bg-success-bg text-success hover:bg-emerald-100",
  brand: "border-brand/30 bg-brand-soft text-brand-text hover:bg-sky-100",
};

/**
 * Học một buổi thẻ ghi nhớ: xem mặt trước → Lật (phím Cách / Enter) → tự chấm 1–4.
 * Bấm Quên thì thẻ quay lại cuối buổi một lần nữa (chỉ lần chấm đầu được tính vào lịch ôn).
 * Chấm xong chuyển thẻ ngay, ghi lên máy chủ ở nền.
 */
export function FlashcardStudy({ cards, deckName, frontHint }: { cards: StudyCard[]; deckName: string; frontHint: string }) {
  const [queue, setQueue] = useState(cards.map((c) => ({ ...c, again: false })));
  const [pos, setPos] = useState(0);
  const [flip, setFlip] = useState(false);
  const [tally, setTally] = useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const cur = queue[pos];
  const done = pos >= queue.length;

  const rate = useCallback((g: Rating) => {
    if (!cur || !flip) return;
    if (!cur.again) { setTally((t) => ({ ...t, [g]: t[g] + 1 })); void rateFlashcardAction(cur.id, g).catch(() => {}); }
    if (g === 1 && !cur.again) setQueue((q) => [...q, { ...cur, again: true }]);
    setFlip(false);
    setPos((p) => p + 1);
  }, [cur, flip]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if ((e.key === " " || e.key === "Enter") && !flip) { e.preventDefault(); setFlip(true); }
      else if (flip && ["1", "2", "3", "4"].includes(e.key)) rate(Number(e.key) as Rating);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flip, done, rate]);

  if (!cards.length) return (
    <div className="card text-center">
      <p className="text-4xl">🎉</p>
      <p className="mt-2 font-bold text-navy">Không còn thẻ nào cần học trong bộ này hôm nay.</p>
      <p className="mt-1 text-sm text-muted">Thẻ đã học sẽ quay lại đúng lúc bạn sắp quên. Mỗi ngày có thêm tối đa 20 thẻ mới.</p>
      <Link href="/the-ghi-nho" className="btn mt-4">Về danh sách bộ thẻ</Link>
    </div>
  );

  if (done) {
    const total = tally[1] + tally[2] + tally[3] + tally[4];
    return (
      <div className="card text-center">
        <p className="text-4xl">✅</p>
        <p className="mt-2 text-lg font-extrabold text-navy">Xong buổi học {deckName}: {total} thẻ</p>
        <ul className="mx-auto mt-4 grid max-w-md grid-cols-4 gap-2 text-sm">
          {RATINGS.map((r) => <li key={r.g} className={`rounded-xl border px-2 py-2 font-bold ${TONE[r.tone]}`}>{tally[r.g]}<span className="block text-xs font-semibold">{r.label}</span></li>)}
        </ul>
        <p className="mt-4 text-sm text-muted">Thẻ bấm Quên sẽ gặp lại ngày mai. Quay lại mỗi ngày để giữ chuỗi ôn tập.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3"><Link href="/the-ghi-nho" className="btn">Bộ thẻ khác</Link><Link href="/on-tap" className="btn-outline">Ôn câu trắc nghiệm</Link></div>
      </div>
    );
  }

  const remain = queue.length - pos;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-semibold text-muted">Còn {remain} thẻ{cur.isNew && !cur.again ? " · thẻ mới" : cur.again ? " · gặp lại" : ""}</span>
        <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><span className="block h-full rounded-full bg-brand transition-all" style={{ width: `${(pos / queue.length) * 100}%` }} /></div>
      </div>

      <button type="button" onClick={() => setFlip(true)} disabled={flip} aria-label={flip ? "Mặt sau của thẻ" : "Lật thẻ"}
        className="card flex min-h-[18rem] w-full flex-col items-center justify-center gap-4 !rounded-3xl px-6 py-8 text-center transition disabled:cursor-default">
        <Rich text={cur.front} className="text-3xl font-extrabold leading-snug text-navy sm:text-4xl" />
        {flip ? (
          <span className="block w-full border-t border-slate-200 pt-4">
            <Rich text={cur.back} className="block text-lg leading-relaxed text-ink sm:text-xl" />
            {cur.note && <span className="mt-3 block text-sm text-muted"><Rich text={cur.note} /></span>}
          </span>
        ) : <span className="text-sm font-semibold text-muted">{frontHint} rồi bấm để lật <kbd className="ml-1 rounded border border-slate-300 px-1.5 text-xs">Cách</kbd></span>}
      </button>

      {flip ? (
        <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="Bạn nhớ thẻ này thế nào?">
          {RATINGS.map((r) => (
            <button key={r.g} type="button" onClick={() => rate(r.g)} className={`rounded-2xl border px-2 py-3 text-center font-bold transition ${TONE[r.tone]}`}>
              {r.label}<span className="block text-xs font-semibold opacity-80">{cur.again ? "—" : fmtDays(cur.preview[r.g])}</span>
              <kbd className="mt-1 hidden text-[10px] font-semibold opacity-60 sm:block">phím {r.key}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" onClick={() => setFlip(true)} className="btn btn-lg mt-4 w-full">Lật thẻ</button>
      )}
      <p className="mt-3 text-center text-xs text-muted">Tự chấm thật lòng: chấm Dễ khi chưa nhớ sẽ làm thẻ quay lại quá muộn.</p>
    </div>
  );
}
