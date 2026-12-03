"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TutorMode } from "@/lib/tutor-persona";
import { speakable } from "@/lib/tts-text";
import { NguuAvatar, type NguuReaction, type NguuState } from "./NguuAvatar";
import { ChatMarkdown } from "./ChatMarkdown";
import { Icon } from "./Icon";
import { useListen } from "./useListen";
import type { Voice } from "./useSpeech";

const VOICES: Record<Voice, { icon: string; name: string; desc: string; next: Voice }> = {
  fast: { icon: "⚡", name: "Nhanh", desc: "Giọng nhanh: đọc liền mạch", next: "natural" },
  natural: { icon: "✨", name: "Tự nhiên", desc: "Giọng tự nhiên (Chirp 3 HD, mặc định): có cảm xúc, vẫn nhanh", next: "expressive" },
  expressive: { icon: "🎭", name: "Diễn", desc: "Giọng diễn (Gemini): xéo xắt nhất nhưng có lúc ngập ngừng", next: "fast" },
};

const RATES = [1, 1.25, 1.5];

/**
 * Chế độ "Gọi Ngưu AI": phủ toàn màn hình (portal ra body, không bị khung chat cắt), Ngưu AI (video) to ở giữa,
 * bong bóng chat hiện câu đang đọc, sóng âm khi nói, micro để hỏi bằng giọng (nói chuyện liên tục) hoặc gõ chữ.
 * Nút Lịch sử chuyển phần giữa thành danh sách tin nhắn (Markdown + công thức). Dùng chung hội thoại và lượt hỏi với khung chat.
 */
export function NguuCall(p: {
  mode: TutorMode; state: NguuState; reaction: NguuReaction | null; speaking: boolean; loading: boolean; pending: boolean;
  caption: string; lastReply: string; error: string; out: boolean; left: number | null; limit: number | null;
  rate: number; setRate: (r: number) => void; voice: Voice; setVoice: (v: Voice) => void; onSend: (text: string) => void; onStop: () => void; onClose: () => void;
  msgs: { role: "user" | "assistant"; content: string }[];
}) {
  const mic = useListen();
  const [mounted, setMounted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [history, setHistory] = useState(false);
  const [asked, setAsked] = useState(""); // câu vừa hỏi, hiện trong bong bóng lúc chờ Ngưu AI nghĩ
  const ask = (t: string) => { setAsked(t); p.onSend(t); };
  const [handsFree, setHandsFree] = useState(true);
  const wasBusy = useRef(false);
  const histEnd = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLParagraphElement>(null);
  const roast = p.mode === "roast";

  useEffect(() => { setMounted(true); const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [p]);
  useEffect(() => { if (history) histEnd.current?.scrollIntoView({ block: "end" }); }, [history, p.msgs.length, p.pending]);

  // Nói chuyện rảnh tay: vào cuộc gọi là nghe luôn; Ngưu AI nói xong thì tự mở micro nghe tiếp (tắt được)
  const listen = () => { if (!p.out && mic.supported && !mic.listening) { p.onStop(); mic.start(ask); } };
  useEffect(() => { if (mic.supported && handsFree) listen(); }, [mic.supported]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const busy = p.speaking || p.loading || p.pending;
    if (wasBusy.current && !busy && handsFree && !typing && !p.error) { const id = setTimeout(listen, 400); wasBusy.current = false; return () => clearTimeout(id); }
    wasBusy.current = busy;
  }, [p.speaking, p.loading, p.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const firstSentence = (s: string) => speakable(s).replace(/\n+/g, " ").split(/(?<=[.!?…])\s/)[0]?.slice(0, 240) ?? "";
  // chữ đang chảy về (trả lời chưa xong): hiện câu mới nhất trong bong bóng trong lúc chờ giọng
  const live = p.pending && p.msgs.at(-1)?.role === "assistant" ? p.msgs.at(-1)!.content : "";
  // Bong bóng có nhãn ai đang nói + nội dung, đi theo đúng thứ tự một lượt: bạn nói → bạn đã hỏi (chờ Ngưu AI nghĩ)
  // → chữ Ngưu AI đang viết (hiện dần, tự cuộn xuống, không nhảy câu) → câu đang đọc.
  const [label, bubble] = mic.listening ? ["Bạn đang nói", mic.heard ? `“${mic.heard}”` : "Cứ nói thoải mái, ngừng 2–3 giây là mình gửi"]
    : p.caption ? ["Ngưu AI", p.caption]
    // chưa có tiếng: chỉ hiện CÂU ĐẦU đang viết (đúng câu sắp được đọc), không hiện cả đoạn rồi nhảy lùi về câu đầu khi bắt đầu đọc
    : live ? ["Ngưu AI đang trả lời", firstSentence(live)]
    : p.pending && asked ? ["Bạn hỏi", `“${asked}”`]
    : p.pending ? ["Ngưu AI", roast ? "Để tao nghĩ đã… câu này mà cũng hỏi" : "Đợi mình nghĩ chút nhé…"]
    : p.loading && p.lastReply ? ["Ngưu AI", firstSentence(p.lastReply)]
    // hết lượt: nói rõ lý do micro bị khóa (trước đây vẫn ghi "Hỏi đi" làm tưởng là lỗi)
    : p.out ? ["Hết lượt hôm nay", roast ? `Hết sạch ${p.limit ?? ""} lượt rồi mày ơi, mai quay lại hỏi tiếp. Muốn hỏi nhiều hơn thì nâng gói.` : `Bạn đã dùng hết ${p.limit ?? ""} lượt hỏi hôm nay. Lượt mới có lúc 0 giờ, hoặc nâng gói để hỏi nhiều hơn.`]
    : p.lastReply ? ["Ngưu AI", firstSentence(p.lastReply)]
    : ["Ngưu AI", roast ? "Hỏi đi, tao nghe. Bấm micro mà nói." : "Chào bạn! Bấm micro và hỏi mình nhé."];
  const status = mic.listening ? "Đang nghe bạn nói…" : p.speaking ? "Đang nói…" : p.pending ? "Đang suy nghĩ…" : p.loading ? "Đang lấy giọng…" : p.out ? "Hết lượt hỏi hôm nay" : "Sẵn sàng";

  // chữ đang chảy: bong bóng tự cuộn xuống dòng mới nhất
  useEffect(() => { const el = bubbleRef.current; if (el && label === "Ngưu AI đang trả lời") el.scrollTop = el.scrollHeight; }, [bubble, label]);

  const talk = () => { if (p.out) return; if (mic.listening) mic.stop(); else listen(); };

  if (!mounted) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Gọi Ngưu AI" className={`fixed inset-0 z-[70] flex flex-col text-white ${roast ? "bg-gradient-to-b from-[#3b0a0a] via-[#5b1020] to-[#1a0612]" : "bg-gradient-to-b from-[#0b1f4a] via-[#1e2f86] to-[#120c3a]"}`}>
      <div aria-hidden="true" className="dots pointer-events-none absolute inset-0 opacity-20" />

      {/* đầu */}
      <header className="relative mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          {history && <NguuAvatar size={44} state={p.state} mode={p.mode} reaction={p.reaction} speaking={p.speaking} />}
          <div className="min-w-0">
            <p className="text-lg font-extrabold leading-tight">Ngưu AI</p>
            <p className="truncate text-xs text-white/70">{roast ? "🔥 Cợt nhả · Bố Đời" : "🎓 Nghiêm túc"}{p.left != null && p.limit != null ? ` · còn ${p.left}/${p.limit} lượt` : ""}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setHistory(!history)} aria-pressed={history} className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition ${history ? "bg-white text-slate-900" : "bg-white/15 hover:bg-white/25"}`}>
            <Icon name="chat" className="h-4 w-4" />{history ? "Về cuộc gọi" : `Lịch sử${p.msgs.length ? ` (${Math.ceil(p.msgs.length / 2)})` : ""}`}
          </button>
          <button type="button" onClick={p.onClose} aria-label="Kết thúc cuộc gọi" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="x" className="h-5 w-5" /></button>
        </div>
      </header>

      {/* giữa */}
      <main className="relative mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col px-4">
        {history ? (
          <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pb-3 pr-1 [scrollbar-color:rgba(255,255,255,.3)_transparent] [scrollbar-width:thin]">
            {!p.msgs.length && <p className="pt-10 text-center text-sm text-white/70">Chưa có câu nào. Bấm micro và hỏi Ngưu AI nhé.</p>}
            {p.msgs.map((m, i) => m.role === "user" ? (
              <div key={i} className="flex justify-end"><p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-white/20 px-4 py-2.5 text-sm">{m.content}</p></div>
            ) : (
              <div key={i} className="flex items-start gap-2">
                <NguuAvatar size={28} mode={p.mode} />
                <div className={`max-w-[88%] rounded-2xl rounded-tl-md px-4 py-3 shadow-lg ${roast ? "bg-[#fff5f5]" : "bg-white"}`}><ChatMarkdown text={m.content} /></div>
              </div>
            ))}
            {p.pending && <div className="flex items-center gap-2 text-sm text-white/70"><NguuAvatar size={28} state="thinking" mode={p.mode} />Đang suy nghĩ…</div>}
            <div ref={histEnd} />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-4">
            <div className="relative grid place-items-center">
              {(p.speaking || mic.listening) && <span aria-hidden="true" className={`nguu-halo absolute h-64 w-64 rounded-full ${mic.listening ? "bg-emerald-400/40" : roast ? "bg-red-500/40" : "bg-sky-400/40"}`} />}
              <span aria-hidden="true" className={`absolute h-72 w-72 rounded-full blur-3xl ${roast ? "bg-red-600/30" : "bg-indigo-500/30"}`} />
              <span aria-hidden="true" className={`absolute h-[15.5rem] w-[15.5rem] rounded-full border-2 ${roast ? "border-red-300/40" : "border-sky-300/40"}`} />
              <NguuAvatar size={216} state={p.state} mode={p.mode} reaction={p.reaction} speaking={p.speaking} />
            </div>
            <p className="mt-4 text-sm font-semibold text-white/80" aria-live="polite">{status}</p>
            <div aria-hidden="true" className="mt-2 flex h-7 items-center gap-1.5">
              {p.speaking ? [0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className={`nguu-eq block h-7 w-1.5 rounded-full ${roast ? "bg-red-300" : "bg-sky-300"}`} style={{ animationDelay: `${(i % 4) * 0.12}s` }} />)
                : p.pending || p.loading ? [0, 1, 2].map((i) => <i key={i} className="block h-2.5 w-2.5 animate-bounce rounded-full bg-white/80" style={{ animationDelay: `${i * 0.15}s` }} />)
                : null}
            </div>
            {/* bong bóng chat: câu đang đọc / câu đang nghe; dài thì cuộn trong bong bóng */}
            <div aria-live="polite" className="relative mt-4 w-full max-w-md rounded-3xl bg-white px-5 py-4 text-slate-900 shadow-2xl">
              <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 bg-white" />
              <p className="relative mb-1 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
              <p ref={bubbleRef} className={`relative max-h-36 overflow-y-auto whitespace-pre-line break-words text-[15px] font-semibold leading-relaxed [scrollbar-width:thin] ${bubble.length > 90 ? "text-left" : "text-center"}`}>{bubble}</p>
            </div>
          </div>
        )}
        {(p.error || mic.error) && <p role="alert" className="mx-auto mb-2 max-w-md rounded-xl bg-black/30 px-3 py-2 text-center text-xs text-amber-200">{p.error || mic.error}</p>}
      </main>

      {/* dưới */}
      <footer className="relative mx-auto flex w-full max-w-xl flex-col items-center gap-3 px-4 pb-6 pt-2">
        {typing && (
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { ask(text.trim()); setText(""); } }} className="flex w-full max-w-md items-center gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={p.out} autoFocus placeholder={p.out ? "Đã hết lượt hỏi hôm nay" : "Gõ câu hỏi…"} aria-label="Câu hỏi cho Ngưu AI" className="input !rounded-full !bg-white !text-slate-900" />
            <button disabled={p.out || !text.trim()} aria-label="Gửi" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-slate-900 disabled:opacity-50"><Icon name="send" className="h-4 w-4" /></button>
          </form>
        )}
        <div className="flex items-center gap-5">
          <button type="button" onClick={() => p.setVoice(VOICES[p.voice].next)} aria-label={`${VOICES[p.voice].desc}. Bấm để đổi sang giọng ${VOICES[VOICES[p.voice].next].name}`}
            title={VOICES[p.voice].desc}
            className="grid h-12 min-w-12 place-items-center rounded-full bg-white/15 px-2 text-[11px] font-extrabold leading-tight hover:bg-white/25"><span>{VOICES[p.voice].icon}<br />{VOICES[p.voice].name}</span></button>
          <button type="button" onClick={() => p.setRate(RATES[(RATES.indexOf(p.rate) + 1) % RATES.length] ?? 1.25)} aria-label={`Tốc độ đọc ${p.rate}×, bấm để đổi`} className="grid h-12 w-12 place-items-center rounded-full bg-white/15 text-sm font-extrabold hover:bg-white/25">{p.rate}×</button>
          <button type="button" onClick={talk} disabled={p.out || !mic.supported} aria-pressed={mic.listening} aria-label={mic.listening ? "Dừng nghe" : "Bấm để nói câu hỏi"}
            className={`grid h-20 w-20 place-items-center rounded-full shadow-2xl transition disabled:opacity-40 ${mic.listening ? "scale-110 bg-emerald-500" : roast ? "bg-red-500 hover:bg-red-400" : "bg-sky-500 hover:bg-sky-400"}`}>
            <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
          <button type="button" onClick={() => setTyping(!typing)} aria-pressed={typing} aria-label="Gõ chữ thay vì nói" className={`grid h-12 w-12 place-items-center rounded-full transition ${typing ? "bg-white text-slate-900" : "bg-white/15 hover:bg-white/25"}`}><Icon name="pencil" className="h-5 w-5" /></button>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-white/80">
          <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
          Nói chuyện liên tục
        </label>
        {mic.listening && <p className="text-center text-xs text-white/70">Nói xong im lặng 2–3 giây là tự gửi, hoặc bấm micro để gửi ngay.</p>}
        {p.out && <p className="text-center text-xs text-white/80">Micro tạm khóa vì đã hết lượt. {(p.limit ?? 0) < 100 && <a href="/bang-gia" className="font-bold underline">Xem các gói</a>}</p>}
        {!mic.supported && <p className="text-center text-xs text-white/60">Trình duyệt này chưa nghe được giọng nói, bấm ✎ để gõ chữ (dùng Chrome để nói).</p>}
      </footer>
    </div>,
    document.body,
  );
}
