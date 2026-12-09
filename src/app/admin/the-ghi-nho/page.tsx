import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { DECKS, deckOf } from "@/lib/flashcards";
import { inScope, subjectScope } from "@/lib/reviewer";
import { Rich } from "@/components/Rich";
import { SubmitButton } from "@/components/SubmitButton";
import { approveManyAction, importFlashcardsAction, saveFlashcardAction } from "@/app/flashcard-actions";

export const metadata = { title: "Thẻ ghi nhớ – Quản trị" };

const STATUS = { draft: "Chờ duyệt", approved: "Đã duyệt", rejected: "Đã loại" } as const;
type Status = keyof typeof STATUS;
const PAGE = 40;

export default async function Page({ searchParams }: { searchParams: Promise<{ deck?: string; status?: string; ok?: string }> }) {
  const me = await requireAdmin("questions");
  const sp = await searchParams;
  const scope = await subjectScope(me);
  const decks = DECKS.filter((d) => inScope(scope, d.subject));
  const deck = deckOf(sp.deck ?? "") && decks.some((d) => d.key === sp.deck) ? deckOf(sp.deck!)! : decks[0];
  const status: Status = sp.status === "approved" || sp.status === "rejected" ? sp.status : "draft";
  const db = adminDb();

  if (!deck) return <p className="card">Bạn chưa được gán môn nào có bộ thẻ.</p>;
  const counts = await Promise.all(decks.flatMap((d) => (Object.keys(STATUS) as Status[]).map(async (s) => [`${d.key}|${s}`, (await db.from("flashcards").select("*", { count: "exact", head: true }).eq("deck", d.key).eq("status", s)).count ?? 0] as const)));
  const n = Object.fromEntries(counts);
  const { data: cards, error } = await db.from("flashcards").select("id, front, back, note, origin, batch_id, created_at").eq("deck", deck.key).eq("status", status).order("position").order("created_at").limit(PAGE);
  if (error) return <p className="card text-sm">Chưa có bảng thẻ ghi nhớ. Hãy chạy migration <code>0028_flashcards.sql</code> trong Supabase SQL Editor.</p>;

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-extrabold text-navy">Thẻ ghi nhớ</h1><p className="text-sm text-muted">Thẻ do AI soạn vào mục Chờ duyệt; chỉ thẻ Đã duyệt hiện cho học viên ở <code>/the-ghi-nho</code>. Kiểm tra kỹ pinyin, nghĩa, công thức và đơn vị.</p></div>
      {sp.ok && <p role="status" className="rounded-xl bg-success-bg p-3 text-sm font-medium text-emerald-800">{sp.ok}</p>}

      <nav className="flex flex-wrap gap-2" aria-label="Bộ thẻ">
        {decks.map((d) => <Link key={d.key} href={`?deck=${d.key}&status=${status}`} className={`chip ${d.key === deck.key ? "!bg-brand !text-white" : ""}`}>{d.icon} {d.name} <span className="ml-1 opacity-75">({n[`${d.key}|draft`]} chờ)</span></Link>)}
      </nav>
      <nav className="flex gap-4 border-b border-slate-200 text-sm font-semibold" aria-label="Trạng thái">
        {(Object.keys(STATUS) as Status[]).map((s) => <Link key={s} href={`?deck=${deck.key}&status=${s}`} className={`-mb-px border-b-2 px-1 py-2 ${s === status ? "border-brand text-brand-text" : "border-transparent text-muted hover:text-ink"}`}>{STATUS[s]} ({n[`${deck.key}|${s}`]})</Link>)}
      </nav>

      {status === "draft" && !!cards?.length && (
        <form action={approveManyAction.bind(null, cards.map((c) => c.id), deck.key)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-soft p-3 text-sm">
          <span>Đã xem hết {cards.length} thẻ bên dưới và không có lỗi?</span>
          <SubmitButton className="btn btn-sm" pendingText="Đang duyệt…">Duyệt cả {cards.length} thẻ đang hiện</SubmitButton>
        </form>
      )}

      {!cards?.length ? <p className="card text-sm text-muted">Không có thẻ nào ở mục này.</p> : (
        <ul className="space-y-3">
          {cards.map((c) => (
            <li key={c.id} className="card !p-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl bg-mist p-4 text-center">
                  <p className="text-xs font-semibold uppercase text-muted">Xem trước</p>
                  <Rich text={c.front} className="mt-2 block text-2xl font-extrabold text-navy" />
                  <Rich text={c.back} className="mt-3 block border-t border-slate-200 pt-3 text-ink" />
                  {c.note && <Rich text={c.note} className="mt-2 block text-sm text-muted" />}
                  <p className="mt-3 text-xs text-muted">{c.origin === "ai" ? `AI soạn${c.batch_id ? ` · ${c.batch_id}` : ""}` : "Nhập tay"}</p>
                </div>
                <form action={saveFlashcardAction.bind(null, c.id)} className="space-y-2 text-sm">
                  <label className="block"><span className="font-semibold">Mặt trước</span><textarea name="front" defaultValue={c.front} rows={2} className="input mt-1 w-full" required /></label>
                  <label className="block"><span className="font-semibold">Mặt sau</span><textarea name="back" defaultValue={c.back} rows={3} className="input mt-1 w-full" required /></label>
                  <label className="block"><span className="font-semibold">Ghi chú / ví dụ</span><textarea name="note" defaultValue={c.note ?? ""} rows={2} className="input mt-1 w-full" /></label>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {status !== "approved" && <SubmitButton name="decision" value="approve" className="btn btn-sm" pendingText="Đang lưu…">Lưu và duyệt</SubmitButton>}
                    <SubmitButton name="decision" value="save" className="btn-outline btn-sm" pendingText="Đang lưu…">Lưu</SubmitButton>
                    {status !== "rejected" && <SubmitButton name="decision" value="reject" className="btn-outline btn-sm !text-danger" pendingText="Đang lưu…">Loại</SubmitButton>}
                    {status !== "draft" && <SubmitButton name="decision" value="draft" className="btn-outline btn-sm" pendingText="Đang lưu…">Đưa về chờ duyệt</SubmitButton>}
                  </div>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(n[`${deck.key}|${status}`] ?? 0) > PAGE && <p className="text-sm text-muted">Đang hiện {PAGE} thẻ đầu. Xử lý xong thì tải lại để xem tiếp.</p>}

      <section className="card space-y-3" aria-labelledby="nhap">
        <h2 id="nhap" className="font-bold">Thêm thẻ vào bộ {deck.name}</h2>
        <p className="text-sm text-muted">Mỗi dòng một thẻ: <code>mặt trước | mặt sau | ghi chú</code> (hoặc dán từ Excel, các cột cách nhau bằng Tab). Công thức viết LaTeX trong <code>$...$</code>. Thẻ trùng mặt trước trong bộ sẽ bị bỏ qua.</p>
        <form action={importFlashcardsAction} className="space-y-3">
          <input type="hidden" name="deck" value={deck.key} />
          <textarea name="text" rows={6} className="input w-full font-mono text-sm" placeholder={deck.subject === "chinese" ? "函数 | hánshù: hàm số | 一次函数 yīcì hánshù: hàm bậc nhất" : "Đạo hàm của $\\sin x$ | $\\cos x$"} required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="approve" /> Duyệt luôn (tôi đã kiểm tra nội dung)</label>
          <SubmitButton className="btn" pendingText="Đang thêm…">Thêm thẻ</SubmitButton>
        </form>
      </section>
    </div>
  );
}
