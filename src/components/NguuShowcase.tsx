"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

type Mode = "serious" | "roast";
type Clip = "idle" | "thinking" | "explain" | "proud" | "roast" | "shock" | "facepalm";
type Turn = { q: string; a: string; clip: Clip };

/**
 * Kịch bản mẫu (viết sẵn, không gọi AI, không tốn tiền). Bố Đời chọn câu nhẹ, sạch vì trang chủ ai cũng xem được.
 * Ngưu AI thật trả lời theo hồ sơ học viên (tên, chủ đề yếu, lộ trình), các câu ở đây chỉ để minh họa giọng.
 */
const SCRIPT: Record<Mode, Turn[]> = {
  serious: [
    { q: "Vì sao x² − 5x + 6 = 0 có tổng hai nghiệm bằng 5?", a: "Theo định lý Vi-ét, tổng hai nghiệm là x₁ + x₂ = −b/a. Ở đây a = 1, b = −5 nên tổng bằng 5. Bạn thử tính tích hai nghiệm xem nhé?", clip: "explain" },
    { q: "函数 và 方程 khác nhau thế nào?", a: "函数 (hánshù) là hàm số: quy tắc gán mỗi x một giá trị y. 方程 (fāngchéng) là phương trình: đẳng thức có ẩn cần tìm. Lộ trình hôm nay của bạn có 10 câu Hàm số, làm luôn nhé!", clip: "proud" },
  ],
  roast: [
    { q: "Đạo hàm của x² là gì ạ?", a: "Hả? Câu này mà cũng gọi tao dậy à? Đạo hàm của x² là 2x: hạ số mũ xuống làm hệ số rồi trừ số mũ đi 1. Giờ tự làm x³ đi, sai là tao cho đi chăn bò.", clip: "roast" },
    { q: "Em chọn C… sai thật à?", a: "Tin nóng: một học sinh vừa phát minh ra cách giải mà toán học chưa từng biết tới… vì nó sai. Đáp án là B. Thôi được, hôm nay tao hạ mình giảng lại, nghe cho kỹ vào.", clip: "facepalm" },
  ],
};
const CLIPS: Clip[] = ["idle", "thinking", "explain", "proud", "roast", "facepalm"];

/**
 * Khối giới thiệu Ngưu AI trên trang chủ: video con bò đổi biểu cảm theo đoạn chat mẫu tự chạy, nút chuyển Nghiêm túc / Bố Đời.
 * Chỉ tải video khi cuộn tới (trước đó là ảnh tĩnh); người dùng bật giảm chuyển động thì hiện sẵn cả câu, không chạy chữ.
 */
export function NguuShowcase({ freeTurns }: { freeTurns: number }) {
  const [mode, setMode] = useState<Mode>("roast");
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<"ask" | "think" | "type" | "done">("ask");
  const [typed, setTyped] = useState(0);
  const [active, setActive] = useState(false);
  const [still, setStill] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const vids = useRef<Partial<Record<Clip, HTMLVideoElement | null>>>({});
  const turn = SCRIPT[mode][idx];
  const clip: Clip = phase === "think" ? "thinking" : phase === "type" ? turn.clip : "idle";

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") { setActive(true); return; }
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // chạy kịch bản: hỏi → nghĩ → gõ dần câu trả lời → nghỉ → câu kế tiếp
  useEffect(() => {
    if (!active) return;
    if (still) { setPhase("done"); setTyped(turn.a.length); return; }
    let t: ReturnType<typeof setTimeout>;
    if (phase === "ask") t = setTimeout(() => setPhase("think"), 900);
    else if (phase === "think") t = setTimeout(() => { setTyped(0); setPhase("type"); }, 1300);
    else if (phase === "type") t = typed < turn.a.length ? setTimeout(() => setTyped((n) => n + 2), 28) : setTimeout(() => setPhase("done"), 400);
    else t = setTimeout(() => { setIdx((i) => (i + 1) % SCRIPT[mode].length); setTyped(0); setPhase("ask"); }, 3200);
    return () => clearTimeout(t);
  }, [active, still, phase, typed, turn.a.length, mode]);

  useEffect(() => {
    for (const [c, v] of Object.entries(vids.current)) {
      if (!v) continue;
      if (c === clip && active && !still) { v.currentTime = 0; v.play().catch(() => {}); } else v.pause();
    }
  }, [clip, active, still]);

  const pick = (m: Mode) => { if (m === mode) return; setMode(m); setIdx(0); setTyped(0); setPhase("ask"); };
  const roast = mode === "roast";
  const answer = turn.a.slice(0, typed);

  return (
    <section id="nguu-ai" className="relative isolate scroll-mt-24 overflow-hidden rounded-3xl border border-brand/15 bg-brand-soft px-5 py-10 sm:rounded-[2rem] sm:px-12 sm:py-14">
      <div className="grid items-center gap-10 md:grid-cols-2">
        <div>
          <p className="eyebrow">Ngưu AI · Gia sư AI 24/7</p>
          <h2 className="mt-2 text-3xl font-extrabold leading-tight text-navy sm:text-4xl">Gia sư AI giảng đến khi bạn hiểu, và biết cà khịa khi bạn lười</h2>
          <p className="mt-4 text-slate-700">Ngưu AI biết điểm yếu, lộ trình và ngày thi của bạn. Chọn giọng <b>Nghiêm túc</b> để được giảng ân cần, hoặc <b>Bố Đời</b> để bị khịa một câu rồi mới được giảng.</p>
          <ul className="mt-5 grid gap-3 text-slate-700 sm:grid-cols-2">
            {["Giải từng bước, nói rõ vì sao sai", "Trả lời bằng tiếng Việt, Anh hoặc Trung", "📞 Gọi bằng giọng nói, rảnh tay", `Miễn phí ${freeTurns} lượt hỏi mỗi ngày`].map((t) => (
              <li key={t} className="flex gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white"><Icon name="check" className="h-3 w-3" /></span>{t}</li>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/gia-su" className="btn">📞 Gọi Ngưu AI ngay <Icon name="arrow" className="h-4 w-4" /></Link>
            <Link href="/bang-gia" className="btn-outline">Xem các gói</Link>
          </div>
        </div>

        <div ref={box} className="card mx-auto w-full max-w-md !rounded-3xl !p-4 sm:!p-5">
          <div role="tablist" aria-label="Chế độ Ngưu AI" className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-mist p-1 text-sm font-bold">
            {([["serious", "🎓 Nghiêm túc"], ["roast", "🔥 Bố Đời 16+"]] as const).map(([m, label]) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => pick(m)} className={`rounded-full px-3 py-2 transition ${mode === m ? (m === "roast" ? "bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow" : "bg-brand text-white shadow") : "text-slate-600 hover:text-navy"}`}>{label}</button>
            ))}
          </div>
          <div className="flex flex-col items-center">
            <div className={`relative h-40 w-40 overflow-hidden rounded-full sm:h-48 sm:w-48 ${roast ? "nguu-heat" : "ring-4 ring-amber-300/70"}`}>
              <img src="/nguu/v/poster-full.webp" alt="Ngưu AI, gia sư AI hình chú bò đeo kính" className="absolute inset-0 h-full w-full object-cover" />
              {active && !still && CLIPS.map((c) => (
                <video key={c} ref={(el) => { vids.current[c] = el; }} src={`/nguu/v/${c}-full.mp4`} muted playsInline loop={c === "idle" || c === "thinking"} preload="auto" aria-hidden="true"
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${c === clip ? "opacity-100" : "opacity-0"}`} />
              ))}
            </div>
            <p className="mt-2 text-xs font-semibold text-muted" aria-live="polite">{phase === "think" ? "Ngưu AI đang nghĩ…" : phase === "type" ? "Ngưu AI đang trả lời…" : roast ? "Chế độ Bố Đời: cay nhưng sạch" : "Chế độ Nghiêm túc"}</p>
          </div>
          <div className="mt-4 min-h-[11rem] space-y-2.5 text-sm">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-3.5 py-2 text-white">{turn.q}</p>
            {phase === "think" && <p className="w-fit rounded-2xl rounded-bl-sm bg-mist px-3.5 py-2 text-slate-500">• • •</p>}
            {(phase === "type" || phase === "done") && <p className="w-fit max-w-[92%] rounded-2xl rounded-bl-sm bg-mist px-3.5 py-2.5 leading-relaxed text-ink">{answer}{phase === "type" && <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-pulse bg-ink" />}</p>}
          </div>
          <p className="mt-3 text-center text-[11px] text-muted">Hội thoại minh họa. Ngưu AI thật trả lời theo hồ sơ học tập của bạn.</p>
        </div>
      </div>
    </section>
  );
}
