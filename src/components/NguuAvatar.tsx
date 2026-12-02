"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import type { TutorMode } from "@/lib/tutor-persona";

export type NguuState = "idle" | "thinking" | "talking";
/** Phản ứng một lần sau câu trả lời (máy chủ chọn theo đúng/sai của câu đang xét, xem askTutor). */
export type NguuReaction = "explain" | "roast" | "facepalm" | "proud" | "shock";
type Clip = "idle" | "thinking" | NguuReaction;

/** Video lặp liên tục; các video còn lại phát một lần rồi về idle. */
const LOOP: Clip[] = ["idle", "thinking"];
/** Trong lúc đang đọc thành tiếng: hết một video phản ứng thì nối video khác để Ngưu AI "diễn" suốt câu trả lời. */
const SPEAKING: Record<TutorMode, Clip[]> = { roast: ["roast", "shock", "facepalm", "roast"], serious: ["explain", "proud", "explain"] };

/**
 * Ngưu AI: avatar video (public/nguu/v/*.mp4, cắt vuông 384px; idle và thinking không tiếng, video phản ứng có tiếng khi bật loa) theo trạng thái:
 * chờ = idle (lặp), đang nghĩ = thinking (lặp), vừa trả lời = phản ứng một lần (explain / roast / facepalm / proud / shock) rồi về idle.
 * Cỡ nhỏ (< 40px, ví dụ cạnh từng tin nhắn) và khi người dùng bật giảm chuyển động thì dùng ảnh tĩnh + hiệu ứng CSS cho nhẹ.
 * Chế độ Bố Đời có viền bốc hỏa.
 */
export function NguuAvatar({ size = 48, state = "idle", mode = "serious", reaction, sound = false, speaking = false, className = "" }: { size?: number; state?: NguuState; mode?: TutorMode; reaction?: NguuReaction | null; sound?: boolean; speaking?: boolean; className?: string }) {
  const want: Clip = state === "thinking" ? "thinking" : state === "talking" ? (reaction ?? (mode === "roast" ? "roast" : "explain")) : "idle";
  const [clip, setClip] = useState<Clip>(want);
  const [still, setStill] = useState(size < 40);
  const ref = useRef<HTMLVideoElement>(null);
  const turn = useRef(0);
  const next = () => {
    if (!speaking) { setClip("idle"); return; }
    const list = SPEAKING[mode];
    turn.current = (turn.current + 1) % list.length;
    const c = list[turn.current];
    if (c === clip) { const v = ref.current; if (v) { v.currentTime = 0; v.play().catch(() => {}); } } else setClip(c);
  };
  useEffect(() => { setClip(want); }, [want]);
  useEffect(() => {
    if (size >= 40 && window.matchMedia("(prefers-reduced-motion: reduce)").matches) setStill(true);
  }, [size]);
  // video phản ứng có tiếng khi bật loa; trình duyệt chặn tự phát có tiếng thì phát không tiếng
  const audible = sound && !LOOP.includes(clip);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = !audible;
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  }, [clip, audible]);

  const motion = state === "talking" ? "nguu-talk" : state === "thinking" ? "nguu-think" : "nguu-breathe";
  const ring = mode === "roast" ? "nguu-heat" : "ring-2 ring-amber-300/70";
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {mode === "roast" && size >= 40 && (
        <>
          <span className="nguu-steam absolute -top-1 left-[18%] z-10" style={{ fontSize: size * 0.2 }}>💢</span>
          <span className="nguu-steam absolute -top-1 right-[14%] z-10" style={{ fontSize: size * 0.17, animationDelay: ".7s" }}>🔥</span>
        </>
      )}
      {still ? (
        <span className={`block h-full w-full origin-bottom ${motion}`}>
          <span className={`relative block h-full w-full overflow-hidden rounded-full bg-amber-100 ${ring}`}>
            <img src="/nguu/avatar-sm.webp" alt="" width={size} height={size} className="h-full w-full object-cover" draggable={false} />
            <span className="nguu-glint pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
          </span>
        </span>
      ) : (
        <span className={`relative block h-full w-full overflow-hidden rounded-full bg-white ${ring}`}>
          <video
            ref={ref}
            key={clip}
            src={`/nguu/v/${clip}.mp4`}
            poster="/nguu/v/poster.webp"
            muted={!audible}
            playsInline
            autoPlay
            preload="auto"
            loop={LOOP.includes(clip)}
            onEnded={next}
            onError={() => setStill(true)}
            className="h-full w-full object-cover"
          />
        </span>
      )}
      {state === "thinking" && size >= 40 && (
        <span className="absolute -right-1 -top-1 z-10 inline-flex gap-0.5 rounded-full bg-surface px-1.5 py-1 shadow ring-1 ring-slate-200">
          {[0, 1, 2].map((i) => <i key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
        </span>
      )}
    </span>
  );
}
