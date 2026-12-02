"use client";
import { useEffect, useRef, useState } from "react";
import type { TutorMode } from "@/lib/tutor-persona";
import { stripAudioTags } from "@/lib/tts-text";
import { NguuAvatar, type NguuReaction, type NguuState } from "./NguuAvatar";
import { Icon } from "./Icon";
import { useListen } from "./useListen";

const RATES = [1, 1.25, 1.5];

/**
 * Chế độ "Gọi Ngưu AI": màn hình riêng, Ngưu AI (video) to ở giữa, bong bóng chat hiện câu đang đọc,
 * sóng âm khi nói, nút micro để hỏi bằng giọng (hoặc gõ chữ). Dùng chung hội thoại, lượt hỏi và giọng đọc với khung chat.
 */
export function NguuCall(p: {
  mode: TutorMode; state: NguuState; reaction: NguuReaction | null; speaking: boolean; loading: boolean; pending: boolean;
  caption: string; lastReply: string; error: string; out: boolean; left: number | null; limit: number | null;
  rate: number; setRate: (r: number) => void; onSend: (text: string) => void; onStop: () => void; onClose: () => void;
  msgs: { role: "user" | "assistant"; content: string }[];
}) {
  const mic = useListen();
  const [typing, setTyping] = useState(false);
  const [history, setHistory] = useState(false); // xem lại lịch sử trò chuyện
  const histEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { if (history) histEnd.current?.scrollIntoView({ block: "end" }); }, [history, p.msgs.length]);
  const [text, setText] = useState("");
  const roast = p.mode === "roast";
  // Nói chuyện rảnh tay: vào cuộc gọi là nghe luôn; Ngưu AI nói xong thì tự mở micro nghe tiếp (tắt được)
  const [handsFree, setHandsFree] = useState(true);
  const wasBusy = useRef(false);
  const listen = () => { if (!p.out && mic.supported && !mic.listening) { p.onStop(); mic.start((t) => p.onSend(t)); } };
  useEffect(() => { if (mic.supported && handsFree) listen(); }, [mic.supported]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const busy = p.speaking || p.loading || p.pending;
    if (wasBusy.current && !busy && handsFree && !typing && !p.error) { const id = setTimeout(listen, 400); wasBusy.current = false; return () => clearTimeout(id); }
    wasBusy.current = busy;
  }, [p.speaking, p.loading, p.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [p]);

  const bubble = mic.listening ? (mic.heard ? `“${mic.heard}”` : "Đang nghe… nói câu hỏi của bạn đi")
    : p.pending ? (roast ? "Để tao nghĩ đã… câu này mà cũng hỏi" : "Đợi mình nghĩ chút nhé…")
    : p.loading ? (roast ? "[đang lấy giọng]…" : "Đang chuẩn bị đọc…")
    : p.caption || (p.lastReply ? stripAudioTags(p.lastReply).split(/(?<=[.!?…])\s/)[0].slice(0, 220) : roast ? "Hỏi đi, tao nghe. Bấm micro mà nói." : "Chào bạn! Bấm micro và hỏi mình nhé.");

  const talk = () => {
    if (p.out) return;
    if (mic.listening) { mic.stop(); return; }
    listen();
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Gọi Ngưu AI" className={`fixed inset-0 z-[60] flex flex-col items-center justify-between overflow-hidden px-4 pb-6 pt-4 text-white ${roast ? "bg-gradient-to-b from-[#3b0a0a] via-[#5b1020] to-[#1a0612]" : "bg-gradient-to-b from-[#0b1f4a] via-[#1e2f86] to-[#120c3a]"}`}>
      <div aria-hidden="true" className="dots pointer-events-none absolute inset-0 opacity-20" />
      {/* đầu: tên, chế độ, lượt hỏi, đóng */}
      <div className="relative flex w-full max-w-md items-center justify-between">
        <div>
          <p className="text-lg font-extrabold">Ngưu AI</p>
          <p className="text-xs text-white/70">{roast ? "🔥 Cợt nhả · Bố Đời" : "🎓 Nghiêm túc"}{p.left != null && p.limit != null ? ` · còn ${p.left}/${p.limit} lượt` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setHistory(!history)} aria-pressed={history} aria-label="Lịch sử trò chuyện" className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${history ? "bg-white text-slate-900" : "bg-white/15 hover:bg-white/25"}`}><Icon name="chat" className="h-4 w-4" />Lịch sử{p.msgs.length ? ` (${Math.ceil(p.msgs.length / 2)})` : ""}</button>
          <button type="button" onClick={p.onClose} aria-label="Kết thúc cuộc gọi" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="x" className="h-5 w-5" /></button>
        </div>
      </div>

      {/* giữa: Ngưu AI to + vầng sáng + bong bóng chat + sóng âm */}
      <div className="relative flex w-full max-w-md flex-col items-center">
        <div className="relative grid place-items-center">
          {(p.speaking || mic.listening) && <span aria-hidden="true" className={`nguu-halo absolute h-64 w-64 rounded-full ${mic.listening ? "bg-emerald-400/40" : roast ? "bg-red-500/40" : "bg-sky-400/40"}`} />}
          <span aria-hidden="true" className={`absolute h-72 w-72 rounded-full blur-3xl ${roast ? "bg-red-600/30" : "bg-indigo-500/30"}`} />
          <NguuAvatar size={232} state={p.state} mode={p.mode} reaction={p.reaction} speaking={p.speaking} />
        </div>

        {/* bong bóng chat (đuôi chỉ lên Ngưu AI) */}
        <div aria-live="polite" className="relative mt-6 w-full rounded-3xl bg-white px-5 py-4 text-[15px] font-semibold leading-relaxed text-slate-900 shadow-2xl">
          <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 bg-white" />
          <p className={`relative max-h-40 overflow-y-auto whitespace-pre-line break-words ${bubble.length > 90 ? "text-left" : "text-center"}`}>{bubble}</p>
        </div>

        <div aria-hidden="true" className="mt-5 flex h-8 items-center gap-1.5">
          {p.speaking ? [0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className={`nguu-eq block h-8 w-1.5 rounded-full ${roast ? "bg-red-300" : "bg-sky-300"}`} style={{ animationDelay: `${(i % 4) * 0.12}s` }} />)
            : p.pending || p.loading ? [0, 1, 2].map((i) => <i key={i} className="block h-2.5 w-2.5 animate-bounce rounded-full bg-white/80" style={{ animationDelay: `${i * 0.15}s` }} />)
            : null}
        </div>
        {(p.error || mic.error) && <p role="alert" className="mt-2 rounded-xl bg-black/30 px-3 py-2 text-center text-xs text-amber-200">{p.error || mic.error}</p>}
      </div>

      {history && (
        <div className="absolute inset-x-0 bottom-44 top-20 z-10 mx-auto w-full max-w-md overflow-y-auto rounded-3xl bg-black/45 p-3 backdrop-blur-md" aria-label="Lịch sử trò chuyện">
          {!p.msgs.length && <p className="p-4 text-center text-sm text-white/70">Chưa có câu nào. Bấm micro và hỏi Ngưu AI nhé.</p>}
          <div className="space-y-2">
            {p.msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${m.role === "user" ? "rounded-br-md bg-sky-500 text-white" : "rounded-bl-md bg-white text-slate-900"}`}>{m.role === "assistant" ? stripAudioTags(m.content) : m.content}</div>
              </div>
            ))}
          </div>
          <div ref={histEnd} />
        </div>
      )}

      {/* dưới: tốc độ, micro, gõ chữ */}
      <div className="relative flex w-full max-w-md flex-col items-center gap-3">
        {typing && (
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { p.onSend(text.trim()); setText(""); } }} className="flex w-full items-center gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={p.out} autoFocus placeholder={p.out ? "Đã hết lượt hỏi hôm nay" : "Gõ câu hỏi…"} aria-label="Câu hỏi cho Ngưu AI" className="input !rounded-full !bg-white !text-slate-900" />
            <button disabled={p.out || !text.trim()} aria-label="Gửi" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-slate-900 disabled:opacity-50"><Icon name="send" className="h-4 w-4" /></button>
          </form>
        )}
        <div className="flex items-center gap-5">
          <button type="button" onClick={() => p.setRate(RATES[(RATES.indexOf(p.rate) + 1) % RATES.length] ?? 1.25)} aria-label={`Tốc độ đọc ${p.rate}×, bấm để đổi`} className="grid h-12 w-12 place-items-center rounded-full bg-white/15 text-sm font-extrabold hover:bg-white/25">{p.rate}×</button>
          <button type="button" onClick={talk} disabled={p.out || !mic.supported} aria-pressed={mic.listening} aria-label={mic.listening ? "Dừng nghe" : "Bấm để nói câu hỏi"}
            className={`grid h-20 w-20 place-items-center rounded-full shadow-2xl transition disabled:opacity-40 ${mic.listening ? "scale-110 bg-emerald-500" : roast ? "bg-red-500 hover:bg-red-400" : "bg-sky-500 hover:bg-sky-400"}`}>
            <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
          <button type="button" onClick={() => setTyping(!typing)} aria-pressed={typing} aria-label="Gõ chữ thay vì nói" className="grid h-12 w-12 place-items-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="pencil" className="h-5 w-5" /></button>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-white/80">
          <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
          Nói chuyện liên tục (Ngưu AI nói xong tự nghe tiếp)
        </label>
        <p className="text-xs text-white/60">{!mic.supported ? "Trình duyệt này chưa nghe được giọng nói, bấm ✎ để gõ chữ (dùng Chrome để nói)." : mic.listening ? "Nói xong thì dừng, Ngưu AI tự gửi." : "Bấm micro để nói · ✎ để gõ chữ"}</p>
      </div>
    </div>
  );
}
