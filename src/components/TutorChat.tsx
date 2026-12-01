"use client";
import Link from "next/link";
import { useRef, useState, useTransition, useEffect, useSyncExternalStore } from "react";
import { askTutor, tutorStatus, type ChatMsg } from "@/app/tutor-actions";
import { Icon } from "./Icon";

/**
 * Số lượt hỏi hôm nay dùng chung cho mọi khung chat trên trang (thẻ nổi, trang kết quả có nhiều câu, /gia-su):
 * hỏi ở khung này thì khung khác cũng thấy số mới. Lấy từ máy chủ một lần, cập nhật sau mỗi câu trả lời.
 */
type Quota = { left: number; limit: number };
let quota: Quota | null = null, loading = false;
const subs = new Set<() => void>();
const setQuota = (q: Quota) => { quota = q; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
function useQuota() {
  const q = useSyncExternalStore(subscribe, () => quota, () => null);
  useEffect(() => {
    if (quota || loading) return;
    loading = true;
    tutorStatus().then((r) => { if (r) setQuota({ left: r.left, limit: r.limit }); }).finally(() => { loading = false; });
  }, []);
  return q;
}

export function TutorChat({ ctx, suggestions = [], compact = false, dock = false }: { ctx?: { attemptId: string; questionId: string }; suggestions?: string[]; compact?: boolean; dock?: boolean }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const q = useQuota();
  const out = q?.left === 0;
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, pending]);

  function send(q: string) {
    const content = q.trim();
    if (!content || pending || out) return;
    const next = [...msgs, { role: "user" as const, content }];
    setMsgs(next); setText(""); setError("");
    start(async () => {
      const r = await askTutor(next, ctx);
      if (r.reply) setMsgs([...next, { role: "assistant", content: r.reply }]);
      if (r.error) setError(r.error);
      if (typeof r.left === "number") setQuota({ left: r.left, limit: r.limit ?? quota?.limit ?? r.left });
    });
  }

  return (
    <div className={`flex flex-col ${dock ? "min-h-0 flex-1" : compact ? "" : "card !p-0 overflow-hidden"}`}>
      <div className={`space-y-3 overflow-y-auto p-4 ${dock ? "min-h-0 flex-1" : compact ? "max-h-72" : "h-[26rem]"}`}>
        {!msgs.length && (
          <div className="py-4 text-center text-sm text-muted">
            <span className="mx-auto mb-2 grid h-11 w-11 place-items-center rounded-full bg-brand text-white"><Icon name="sparkles" /></span>
            {ctx ? "Hỏi mình bất cứ điều gì về câu này." : "Mình là Gia sư AI. Hỏi mình về Toán, Vật lý, Hóa học hoặc tiếng Trung chuyên ngành."}
            {suggestions.length > 0 && <div className="mt-3 flex flex-wrap justify-center gap-2">{suggestions.map((s) => <button key={s} onClick={() => send(s)} className="inline-flex min-h-[2.75rem] items-center rounded-full border border-slate-200 bg-surface px-4 text-xs font-semibold text-ink hover:border-brand hover:text-brand-text">{s}</button>)}</div>}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-slate-100"}`}>{m.content}</div>
          </div>
        ))}
        {pending && <div className="flex"><div className="rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3"><span className="inline-flex gap-1">{[0, 1, 2].map((i) => <i key={i} className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}</span></div></div>}
        <div ref={end} />
      </div>
      {error && <p className="mx-4 mb-2 rounded-lg bg-warning-bg p-2 text-xs text-warning">{error}{out && q.limit < 100 && <> <Link href="/bang-gia" className="font-semibold underline">Xem các gói</Link></>}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 border-t border-slate-200 p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={out} placeholder={out ? "Đã hết lượt hỏi hôm nay" : "Nhập câu hỏi…"} aria-label="Câu hỏi cho Gia sư AI" className="input !rounded-full" />
        <button disabled={pending || out || !text.trim()} className="btn !px-4" aria-label="Gửi"><Icon name="send" className="h-4 w-4" /></button>
      </form>
      {q && (() => {
        const pct = q.limit ? Math.round((q.left / q.limit) * 100) : 0;
        const tone = out ? "bg-red-500" : pct <= 30 ? "bg-amber-500" : "bg-emerald-500";
        return (
          <div className="px-4 pb-3" aria-live="polite">
            <div className={`mb-1 flex items-center justify-between gap-2 text-xs ${out ? "text-danger" : "text-muted"}`}>
              <span><Icon name="sparkles" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />Còn <b className="text-ink">{q.left}/{q.limit}</b> lượt hỏi hôm nay</span>
              {q.limit < 100 && <Link href="/bang-gia" className="font-semibold text-brand-text hover:underline">{out ? "Nâng cấp" : "Thêm lượt"}</Link>}
            </div>
            <div role="meter" aria-label="Lượt hỏi Gia sư AI còn lại hôm nay" aria-valuemin={0} aria-valuemax={q.limit} aria-valuenow={q.left} className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full transition-all duration-500 ${tone}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted">Mỗi câu hỏi tính 1 lượt · làm mới lúc 0 giờ</p>
          </div>
        );
      })()}
    </div>
  );
}
