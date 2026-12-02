"use client";
import Link from "next/link";
import { useRef, useState, useTransition, useEffect, useSyncExternalStore } from "react";
import { setTutorMode, tutorStatus, type ChatMsg } from "@/app/tutor-actions";
import { streamTutor } from "./tutorStream";
import type { TutorMode } from "@/lib/tutor-persona";
import { Icon } from "./Icon";
import { NguuAvatar, type NguuReaction } from "./NguuAvatar";
import { useSpeech } from "./useSpeech";
import { NguuCall } from "./NguuCall";
import { ChatMarkdown } from "./ChatMarkdown";


/**
 * Trạng thái Ngưu AI dùng chung cho mọi khung chat trên trang (thẻ nổi, trang kết quả có nhiều câu, /gia-su):
 * số lượt hỏi hôm nay và chế độ (nghiêm túc / Bố Đời). Lấy lại từ máy chủ khi khung được dựng, khi mở thẻ nổi
 * (sự kiện "nguu-refresh"), khi quay lại tab và khi cũ quá 60 giây, vì thẻ nổi nằm ở khung trang, không tải lại khi
 * chuyển trang hay đổi tài khoản (trước đây giữ số lượt của tài khoản cũ).
 */
type Tutor = { left: number; limit: number; mode: TutorMode; consented: boolean; modeReady: boolean };
let store: Tutor | null = null, loading = false, loadedAt = 0;
const subs = new Set<() => void>();
const setStore = (p: Partial<Tutor>) => { if (store) { store = { ...store, ...p }; subs.forEach((f) => f()); } };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
function refreshTutor(force = false) {
  if (loading || (!force && store && Date.now() - loadedAt < 60_000)) return;
  loading = true;
  tutorStatus().then((r) => {
    // lấy lại lỗi / trục trặc phiên thì GIỮ trạng thái cũ (trước đây về null → coi như chế độ Nghiêm túc, đọc nhầm giọng nữ)
    if (r) store = { left: r.left, limit: r.limit, mode: r.mode, consented: r.consented, modeReady: r.modeReady };
    loadedAt = Date.now();
    subs.forEach((f) => f());
  }).finally(() => { loading = false; });
}
function useTutor() {
  const t = useSyncExternalStore(subscribe, () => store, () => null);
  useEffect(() => {
    refreshTutor(true);
    const force = () => refreshTutor(true);
    const soft = () => { if (document.visibilityState === "visible") refreshTutor(); };
    window.addEventListener("nguu-refresh", force);
    document.addEventListener("visibilitychange", soft);
    return () => { window.removeEventListener("nguu-refresh", force); document.removeEventListener("visibilitychange", soft); };
  }, []);
  return t;
}

const MODES: Record<TutorMode, { icon: string; title: string; desc: string }> = {
  serious: { icon: "🎓", title: "Nghiêm túc", desc: "Giảng từng bước, nhẹ nhàng, dễ hiểu" },
  roast: { icon: "🔥", title: "Cợt nhả · Bố Đời", desc: "Xưng tao – mày, cà khịa lỗi sai, vẫn dạy đến nơi" },
};

/** Hộp xác nhận bật chế độ Bố Đời: phải tích ô "Tôi đã hiểu" mới bật được; máy chủ lưu thời điểm đồng ý. */
function RoastConsent({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-labelledby="roast-title" className="rounded-2xl border-2 border-red-300 bg-danger-bg p-4 text-left text-sm text-ink">
      <p id="roast-title" className="flex items-center gap-2 font-extrabold text-red-700"><span aria-hidden="true">🔥</span>Bật chế độ Cợt nhả · Bố Đời?</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
        <li>Ngưu AI sẽ <b>xưng “tao”, gọi bạn là “mày”</b> và <b>cà khịa mỗi khi bạn làm sai</b>, theo kiểu đùa vui.</li>
        <li>Vẫn <b>giảng đúng và đủ</b> từng bước như chế độ nghiêm túc.</li>
        <li>Không chửi tục, không chê ngoại hình, gia đình, vùng miền, giới tính, hoàn cảnh.</li>
        <li>Gõ “thôi đi” hoặc “nghiêm túc đi” bất cứ lúc nào là Ngưu AI dịu giọng; đổi lại chế độ Nghiêm túc chỉ với một lần bấm.</li>
      </ul>
      <label className="mt-3 flex items-start gap-2 font-semibold">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-red-600" />
        <span>Tôi từ 16 tuổi trở lên, đã hiểu Ngưu AI chỉ trêu chọc cho vui, không nhằm xúc phạm, và tự nguyện bật chế độ này.</span>
      </label>
      {err && <p role="alert" className="mt-2 text-xs text-danger">{err}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={!ok || pending} onClick={() => start(async () => { const r = await setTutorMode("roast", true); if (r.error) setErr(r.error); else { setStore({ mode: "roast", consented: true }); onDone(); } })}
          className="btn !bg-red-600 hover:!bg-red-700 disabled:opacity-50">{pending ? "Đang bật…" : "Bật chế độ Bố Đời"}</button>
        <button type="button" onClick={onCancel} className="btn-outline">Thôi, học nghiêm túc</button>
      </div>
    </div>
  );
}

export function TutorChat({ ctx, suggestions = [], compact = false, dock = false }: { ctx?: { attemptId: string; questionId: string }; suggestions?: string[]; compact?: boolean; dock?: boolean }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false); // đang hiện hộp xác nhận Bố Đời
  const [talking, setTalking] = useState(false);
  const [reaction, setReaction] = useState<NguuReaction | null>(null);
  // loa của Ngưu AI (mặc định bật, nhớ theo trình duyệt)
  const [sound, setSound] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("nguu-sound") === "off") setSound(false); } catch {} }, []);
  const tts = useSpeech();
  const [call, setCall] = useState(false); // chế độ Gọi Ngưu AI (màn hình riêng, luôn đọc thành tiếng)
  const toggleSound = () => { const v = !sound; setSound(v); if (!v) tts.stop(); try { localStorage.setItem("nguu-sound", v ? "on" : "off"); } catch {} };
  const t = useTutor();
  const out = t?.left === 0;
  const mode: TutorMode = t?.mode ?? "serious";
  const [pending, start] = useTransition();
  const [switching, startSwitch] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, pending, asking]);
  useEffect(() => { if (!talking) return; const id = setTimeout(() => setTalking(false), 5200); /* đủ cho video phản ứng 5 giây */ return () => clearTimeout(id); }, [talking]);

  function choose(m: TutorMode) {
    if (!t || m === mode) return;
    if (m === "roast" && !t.consented) { setAsking(true); return; }
    setAsking(false);
    startSwitch(async () => { const r = await setTutorMode(m); if (r.error) setError(r.error); else { setStore({ mode: m }); if (m === "roast") setCall(true); } });
  }

  function send(raw: string) {
    const content = raw.trim();
    if (!content || pending || out) return;
    const next = [...msgs, { role: "user" as const, content }];
    setMsgs(next); setText(""); setError(""); setAsking(false); tts.stop();
    start(async () => {
      // trả lời CHẢY (/api/tutor): chữ hiện dần ngay khi Claude viết; giọng đọc bắt đầu từ câu đầu tiên
      const idx = next.length;
      const live = sound || call ? tts.speakLive(idx, mode) : null;
      let shown = false;
      const r = await streamTutor(next, ctx, call, (full) => {
        if (!full) return;
        shown = true;
        setMsgs([...next, { role: "assistant", content: full }]);
        live?.push(full);
      });
      if (r.reply) {
        setMsgs([...next, { role: "assistant", content: r.reply }]); setReaction(r.reaction ?? null); setTalking(true);
        live?.end(r.reply);
      } else {
        if (shown) setMsgs(next);
        tts.stop();
      }
      if (r.error) setError(r.error);
      if (typeof r.left === "number") setStore({ left: r.left, limit: r.limit ?? store?.limit ?? r.left });
    });
  }

  // đang đọc thành tiếng thì luôn "nói" (Claude còn viết tiếp hay đang chờ đoạn giọng kế không làm avatar chuyển sang "nghĩ")
  const avatarState = tts.speakingId !== null ? "talking" : pending || tts.loadingId !== null ? "thinking" : talking ? "talking" : "idle";
  const roast = mode === "roast";

  const lastReply = [...msgs].reverse().find((m) => m.role === "assistant")?.content ?? "";

  return (
    <div className={`flex flex-col ${dock ? "min-h-0 flex-1" : compact ? "" : "card !p-0 overflow-hidden"}`}>
      {call && (
        <NguuCall mode={mode} state={avatarState} reaction={reaction} speaking={tts.speakingId !== null} loading={tts.loadingId !== null} pending={pending}
          caption={tts.caption} lastReply={lastReply} error={error} out={!!out} left={t?.left ?? null} limit={t?.limit ?? null}
          rate={tts.rate} setRate={tts.setRate} voice={tts.voice} setVoice={tts.setVoice} onSend={send} onStop={tts.stop} onClose={() => { tts.stop(); setCall(false); }} msgs={msgs} />
      )}
      {/* thanh chế độ: luôn thấy, đổi được giữa chừng */}
      <div className={`flex items-center gap-2 border-b px-3 py-2 ${roast ? "border-red-200 bg-danger-bg" : "border-slate-200"}`}>
        <NguuAvatar size={compact ? 40 : 48} state={avatarState} mode={mode} reaction={reaction} sound={sound && !tts.supported} speaking={tts.speakingId !== null} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-extrabold">Ngưu AI <span className={`text-xs font-bold ${roast ? "text-red-600" : "text-muted"}`}>· {MODES[mode].title}</span></p>
          <p className="truncate text-[11px] text-muted">{pending ? (roast ? "Đang soạn bài chửi… à nhầm, bài giảng" : "Đang suy nghĩ…") : MODES[mode].desc}</p>
        </div>
        <button type="button" onClick={() => setCall(true)} aria-label="Gọi Ngưu AI (nói chuyện bằng giọng)" title="Gọi Ngưu AI"
          className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-white shadow ${roast ? "bg-red-600 hover:bg-red-700" : "bg-brand hover:brightness-110"}`}><span aria-hidden="true">📞</span><span className="hidden sm:inline">Gọi</span></button>
        <button type="button" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Tắt tiếng Ngưu AI" : "Bật tiếng Ngưu AI"} title={sound ? "Tắt tiếng" : "Bật tiếng"}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-base hover:bg-slate-100"><span aria-hidden="true">{sound ? "🔊" : "🔇"}</span></button>
        <div role="radiogroup" aria-label="Chế độ Ngưu AI" className="flex shrink-0 rounded-full bg-slate-100 p-0.5 text-xs font-bold">
          {(Object.keys(MODES) as TutorMode[]).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={!t || switching} onClick={() => choose(m)} title={MODES[m].title}
              className={`rounded-full px-2.5 py-1.5 transition ${mode === m ? (m === "roast" ? "bg-red-600 text-white shadow" : "bg-surface text-ink shadow") : "text-muted hover:text-ink"}`}>
              <span aria-hidden="true">{MODES[m].icon}</span><span className="sr-only">{MODES[m].title}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`space-y-3 overflow-y-auto p-4 ${dock ? "min-h-0 flex-1" : compact ? "max-h-80" : "h-[28rem]"}`}>
        {!msgs.length && !asking && (
          <div className="py-2 text-center text-sm">
            {!compact && <NguuAvatar size={112} state={avatarState} mode={mode} reaction={reaction} className="mx-auto mb-2" />}
            <p className="font-bold text-ink">{ctx ? "Hỏi Ngưu AI về câu này" : roast ? "Hỏi đi, tao nghe." : "Chào bạn, mình là Ngưu AI."}</p>
            <p className="mt-0.5 text-xs text-muted">{ctx ? "Ngưu AI biết đề, đáp án và lựa chọn của bạn." : "Toán, Vật lý, Hóa học, tiếng Trung chuyên ngành. Ngưu AI biết lộ trình và chủ đề yếu của bạn."}</p>
            {!compact && (
              <div className="mx-auto mt-3 grid max-w-sm grid-cols-2 gap-2 text-left">
                {(Object.keys(MODES) as TutorMode[]).map((m) => (
                  <button key={m} type="button" disabled={!t || switching} onClick={() => choose(m)} aria-pressed={mode === m}
                    className={`rounded-2xl border-2 p-3 transition hover:-translate-y-0.5 ${mode === m ? (m === "roast" ? "border-red-500 bg-danger-bg" : "border-brand bg-brand-soft") : "border-slate-200 bg-surface hover:border-slate-300"}`}>
                    <span className="text-xl" aria-hidden="true">{MODES[m].icon}</span>
                    <span className={`mt-1 block text-sm font-extrabold ${m === "roast" ? "text-red-700" : "text-navy"}`}>{MODES[m].title}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">{MODES[m].desc}</span>
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setCall(true)} className={`mx-auto mt-3 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 ${roast ? "bg-red-600" : "bg-brand"}`}>
              <span aria-hidden="true">📞</span>Nói chuyện với Ngưu AI bằng giọng
            </button>
            {t && !t.modeReady && <p className="mt-2 text-[11px] text-muted">Chế độ Bố Đời sắp ra mắt.</p>}
            {suggestions.length > 0 && <div className="mt-3 flex flex-wrap justify-center gap-2">{suggestions.map((s) => <button key={s} onClick={() => send(s)} className="inline-flex min-h-[2.75rem] items-center rounded-full border border-slate-200 bg-surface px-4 text-xs font-semibold text-ink hover:border-brand hover:text-brand-text">{s}</button>)}</div>}
          </div>
        )}
        {asking && <RoastConsent onDone={() => { setAsking(false); setCall(true); }} onCancel={() => setAsking(false)} />}
        {msgs.map((m, i) => (
          <div key={i} className={`flex items-end gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && <NguuAvatar size={28} mode={mode} />}
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "whitespace-pre-wrap rounded-br-md bg-brand text-white" : roast ? "rounded-bl-md bg-danger-bg text-ink" : "rounded-bl-md bg-slate-100"}`}>
              {m.role === "assistant" ? <ChatMarkdown text={m.content} /> : m.content}
              {m.role === "assistant" && tts.supported && (
                <button type="button" onClick={() => (tts.speakingId === i || tts.loadingId === i ? tts.stop() : tts.speak(i, m.content, mode))}
                  className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-brand-text hover:underline">
                  <span aria-hidden="true">{tts.loadingId === i ? "⏳" : tts.speakingId === i ? "⏹" : "▶"}</span>{tts.loadingId === i ? "Đang tạo giọng đọc…" : tts.speakingId === i ? "Dừng đọc" : "Nghe Ngưu AI đọc"}
                </button>
              )}
            </div>
          </div>
        ))}
        {pending && msgs.at(-1)?.role !== "assistant" && <div className="flex items-end gap-2"><NguuAvatar size={28} state="thinking" mode={mode} /><div className="rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3"><span className="inline-flex gap-1">{[0, 1, 2].map((i) => <i key={i} className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}</span></div></div>}
        <div ref={end} />
      </div>
      {error && <p className="mx-4 mb-2 rounded-lg bg-warning-bg p-2 text-xs text-warning">{error}{out && t.limit < 100 && <> <Link href="/bang-gia" className="font-semibold underline">Xem các gói</Link></>}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 border-t border-slate-200 p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={out} placeholder={out ? "Đã hết lượt hỏi hôm nay" : roast ? "Hỏi gì thì hỏi lẹ…" : "Nhập câu hỏi…"} aria-label="Câu hỏi cho Ngưu AI" className="input !rounded-full" />
        <button disabled={pending || out || !text.trim()} className={`btn !px-4 ${roast ? "!bg-red-600 hover:!bg-red-700" : ""}`} aria-label="Gửi"><Icon name="send" className="h-4 w-4" /></button>
      </form>
      {t && (() => {
        const pct = t.limit ? Math.round((t.left / t.limit) * 100) : 0;
        const tone = out ? "bg-red-500" : pct <= 30 ? "bg-amber-500" : "bg-emerald-500";
        return (
          <div className="px-4 pb-3" aria-live="polite">
            <div className={`mb-1 flex items-center justify-between gap-2 text-xs ${out ? "text-danger" : "text-muted"}`}>
              <span><Icon name="sparkles" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />Còn <b className="text-ink">{t.left}/{t.limit}</b> lượt hỏi hôm nay</span>
              {t.limit < 100 && <Link href="/bang-gia" className="font-semibold text-brand-text hover:underline">{out ? "Nâng cấp" : "Thêm lượt"}</Link>}
            </div>
            <div role="meter" aria-label="Lượt hỏi Ngưu AI còn lại hôm nay" aria-valuemin={0} aria-valuemax={t.limit} aria-valuenow={t.left} className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full transition-all duration-500 ${tone}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted">Mỗi câu hỏi tính 1 lượt · làm mới lúc 0 giờ</p>
          </div>
        );
      })()}
    </div>
  );
}
