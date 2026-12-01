import { Rich } from "@/components/Rich";
import { ConfirmButton } from "@/components/ConfirmButton";
import { TEMPLATES, mkRng, seedFor, validateVariant } from "@/lib/templates/index.ts";
import { FEEDBACK_STATUS, isOpen, type FeedbackStatus, type HistoryEntry, type Proposal, type Sample, type SampleLang } from "@/lib/template-feedback";
import { approveFeedbackAction, cancelFeedbackAction, createTemplateFeedbackAction, reviseFeedbackAction, undoFeedbackAction } from "@/app/admin/feedback-actions";

export type FeedbackRow = { id: string; status: FeedbackStatus; note: string; revision: number; proposal: Proposal | null; history: HistoryEntry[]; author: string; created_at: string };

const TONE = { warn: "!bg-warning-bg !text-warning", info: "!bg-brand-soft !text-brand-text", ok: "!bg-success-bg !text-success", bad: "!bg-danger-bg !text-danger", muted: "!bg-slate-100 !text-slate-600" } as const;
const KIND: Record<string, string> = { created: "Gửi góp ý", feedback: "Góp ý thêm", drafting: "AI bắt đầu sửa", proposed: "AI đề xuất bản sửa", needs_human: "Cần người xử lý", approved: "Giáo viên đồng ý áp dụng", applied: "Đã áp dụng", deployed: "Đã lên website", deploy_failed: "Chưa lên website", cancelled: "Hủy", undo: "Yêu cầu hoàn tác", reverted: "Đã hoàn tác" };

/** Câu mẫu hiện tại của khuôn, sinh từ cùng các hạt giống mà bản đề xuất của AI dùng (để so sánh đúng cặp trước/sau). */
export function currentSamples(key: string, n = 3): Sample[] {
  const t = TEMPLATES.find((x) => x.key === key);
  if (!t) return [];
  const out: Sample[] = [];
  for (let i = 0; i < 40 && out.length < n; i++) {
    const v = t.build(mkRng(seedFor(t.key, i)));
    if (v && !validateVariant(v)) out.push({ vi: v.vi, en: v.en, zh: v.zh });
  }
  return out;
}

function SampleView({ s, label, tone }: { s: Sample; label: string; tone: "before" | "after" }) {
  const lang = (l: SampleLang) => (
    <>
      <p className="font-medium"><Rich text={l.body} /></p>
      <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">{l.opts.map((o, k) => <li key={k} className={k === 0 ? "font-semibold text-success" : "text-slate-600"}>{"ABCD"[k]}. <Rich text={o} />{k === 0 && " ✓"}</li>)}</ul>
      <p className="mt-1.5 text-xs text-slate-600"><Rich text={l.steps} /></p>
    </>
  );
  return (
    <div className={`min-w-0 rounded-xl p-3 text-sm ${tone === "after" ? "border border-emerald-200 bg-success-bg/40" : "bg-mist"}`}>
      <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      {lang(s.vi)}
      {(s.en || s.zh) && (
        <details className="mt-2 text-xs"><summary className="cursor-pointer font-semibold text-brand-text">English · 中文</summary>
          <div className="mt-1.5 space-y-2">{s.en && <div>{lang(s.en)}</div>}{s.zh && <div>{lang(s.zh)}</div>}</div>
        </details>
      )}
    </div>
  );
}

/** Khung góp ý sửa khuôn: gửi góp ý, theo dõi trạng thái, xem đề xuất trước/sau, Áp dụng hoặc Chưa ổn. */
export function TemplateFeedbackPanel({ templateKey, rows, back, canDecide, canUndo, names }: { templateKey: string; rows: FeedbackRow[]; back: string; canDecide: boolean; canUndo: boolean; names: Record<string, string> }) {
  const open = rows.find((r) => isOpen(r.status));
  const closed = rows.filter((r) => !isOpen(r.status));
  const busy = open && open.status !== "pending" && open.status !== "needs_human";
  // Câu "trước" do máy chạy nền sinh cùng hạt giống với câu "sau"; đề xuất cũ không có thì sinh lại từ mã đang chạy.
  const before = open?.status === "proposed" ? open.proposal?.before ?? currentSamples(templateKey, open.proposal?.samples.length ?? 3) : [];
  const lastApplied = !open && canUndo ? rows.find((r) => r.status === "applied") : undefined;
  const impact = open?.proposal?.impact;
  const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

  return (
    <section id="gop-y" aria-labelledby="gop-y-h" className="card space-y-4 scroll-mt-24">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="gop-y-h" className="text-lg font-bold">Góp ý sửa khuôn</h2>
        {open && <span className={`chip ${TONE[FEEDBACK_STATUS[open.status].tone]}`}>{FEEDBACK_STATUS[open.status].label}</span>}
      </div>
      <p className="max-w-3xl text-sm text-slate-600">Dùng khi cần sửa <b>cả khuôn</b> (câu chữ đề, công thức, đáp án nhiễu, lời giải) mà chưa cần gỡ câu khỏi học viên. AI soạn bản sửa, kiểm tra tự động, rồi gửi lại câu mẫu <b>trước và sau</b> để bạn xem. Câu hiện tại vẫn hiển thị cho học viên cho đến khi bạn bấm <b>Áp dụng</b>. Lỗi nghiêm trọng (đáp án sai) thì vẫn nên gỡ biến thể hoặc loại khuôn ngay.</p>

      {open && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <p className="text-sm text-slate-600">{FEEDBACK_STATUS[open.status].hint}{open.revision > 0 && <> · Lần sửa thứ {open.revision + 1}</>}</p>
          <ol className="space-y-1.5 text-sm">
            {open.history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-2"><span className="text-xs text-muted">{when(h.at)}</span><b className="text-xs">{KIND[h.kind] ?? h.kind}{h.by && names[h.by] ? ` · ${names[h.by]}` : ""}</b><span className="w-full whitespace-pre-wrap text-slate-700">{h.text}</span></li>
            ))}
          </ol>

          {open.status === "proposed" && open.proposal && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              <div className="rounded-xl bg-brand-soft p-3 text-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-brand-text">AI đã sửa</p>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{open.proposal.summary}</p>
                {impact && <p className="mt-2 text-xs text-slate-600">Nếu áp dụng: <b>{impact.update}</b> câu đang có được cập nhật theo khuôn mới (đáp án đúng giữ nguyên vị trí){impact.remove > 0 && <>, <b className="text-danger">{impact.remove}</b> câu bị gỡ vì không còn hợp lệ</>}{impact.manual > 0 && <>, <b>{impact.manual}</b> câu đã sửa tay được giữ nguyên</>}.</p>}
                {open.proposal.run_url && <a href={open.proposal.run_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-brand-text hover:underline">Nhật ký kiểm tra tự động ↗</a>}
              </div>
              {open.proposal.samples.map((after, i) => (
                <div key={i} className="grid gap-2 lg:grid-cols-2">
                  {before[i] ? <SampleView s={before[i]} label={`Câu mẫu ${i + 1} · trước`} tone="before" /> : <div className="rounded-xl bg-mist p-3 text-sm text-muted">Không có câu trước tương ứng.</div>}
                  <SampleView s={after} label={`Câu mẫu ${i + 1} · sau khi sửa`} tone="after" />
                </div>
              ))}
              {canDecide ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  <form action={approveFeedbackAction.bind(null, open.id)}>
                    <input type="hidden" name="back" value={back} />
                    <ConfirmButton className="btn w-full" title="Áp dụng bản sửa?" message="Khuôn sẽ được cập nhật theo bản sửa và toàn bộ biến thể được tạo lại. Câu cũ ngừng xuất hiện trong bài mới; lịch sử làm bài của học viên giữ nguyên." confirmText="Áp dụng">Áp dụng bản sửa</ConfirmButton>
                  </form>
                  <form action={reviseFeedbackAction.bind(null, open.id)} className="flex flex-wrap gap-2">
                    <input type="hidden" name="back" value={back} />
                    <input name="note" required minLength={5} className="input min-w-0 flex-1" placeholder="Chưa ổn ở đâu? (vd: đáp án nhiễu C vẫn trùng)" aria-label="Lý do chưa ổn" />
                    <button className="btn-outline">Chưa ổn, sửa tiếp</button>
                  </form>
                </div>
              ) : <p className="text-sm text-muted">Chỉ giáo viên duyệt môn này hoặc quản trị cấp cao mới áp dụng được.</p>}
            </div>
          )}

          {canDecide && (open.status === "pending" || open.status === "needs_human" || open.status === "proposed") && (
            <form action={cancelFeedbackAction.bind(null, open.id)}>
              <input type="hidden" name="back" value={back} />
              <ConfirmButton danger className="text-sm font-semibold text-danger hover:underline" title="Hủy góp ý?" message="Góp ý và đề xuất (nếu có) sẽ bị hủy; khuôn giữ nguyên." confirmText="Hủy góp ý">Hủy góp ý</ConfirmButton>
            </form>
          )}
        </div>
      )}

      {canDecide && !busy && (
        <form action={createTemplateFeedbackAction.bind(null, templateKey)} className="space-y-2">
          <input type="hidden" name="back" value={back} />
          <label htmlFor={`fb-${templateKey}`} className="label">{open ? "Góp ý thêm (gộp vào góp ý đang chờ)" : "Cần sửa gì ở khuôn này?"}</label>
          <textarea id={`fb-${templateKey}`} name="note" required minLength={5} rows={3} className="input" placeholder="Ví dụ: Đáp án nhiễu 2 quá dễ loại, nên dùng R+1. Bản tiếng Trung thiếu dấu chấm hỏi ở cuối câu." />
          <button className="btn-outline">Gửi góp ý</button>
        </form>
      )}

      {lastApplied && (
        <form action={undoFeedbackAction.bind(null, lastApplied.id)} className="flex flex-wrap items-center gap-2 rounded-xl bg-mist p-3 text-sm">
          <input type="hidden" name="back" value={back} />
          <span className="text-slate-600">Bản sửa gần nhất đã áp dụng ngày {when(lastApplied.proposal?.applied?.at ?? lastApplied.created_at)}.</span>
          <ConfirmButton danger className="font-semibold text-danger hover:underline" title="Hoàn tác bản sửa khuôn?" message="Khuôn trở về như trước khi áp dụng; các câu đã cập nhật được sinh lại như cũ và câu bị gỡ được đưa trở lại. Câu giáo viên sửa tay sau khi áp dụng giữ nguyên. Website được triển khai lại." confirmText="Hoàn tác">Hoàn tác bản sửa</ConfirmButton>
        </form>
      )}

      {closed.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer font-semibold text-brand-text">Góp ý trước đây ({closed.length})</summary>
          <ul className="mt-2 space-y-2">{closed.map((r) => <li key={r.id} className="rounded-lg bg-mist p-2"><span className={`chip mr-2 ${TONE[FEEDBACK_STATUS[r.status].tone]}`}>{FEEDBACK_STATUS[r.status].label}</span><span className="text-xs text-muted">{when(r.created_at)}</span><p className="mt-1 whitespace-pre-wrap">{r.note}</p></li>)}</ul>
        </details>
      )}
    </section>
  );
}
