/* eslint-disable @next/next/no-img-element */
import type { TutorMode } from "@/lib/tutor-persona";

export type NguuState = "idle" | "thinking" | "talking";

/**
 * Ngưu AI chuyển động bằng CSS trên ảnh tĩnh (public/nguu): thở nhẹ khi chờ, nghiêng đầu khi đang nghĩ,
 * gật gù khi vừa trả lời, kính lóe sáng định kỳ; chế độ Bố Đời có viền bốc hỏa và hơi nóng bốc lên.
 * Sau này có video biểu cảm thì thay phần <img> bằng <video> theo `state`, giữ nguyên chỗ dùng.
 */
export function NguuAvatar({ size = 48, state = "idle", mode = "serious", className = "" }: { size?: number; state?: NguuState; mode?: TutorMode; className?: string }) {
  const motion = state === "talking" ? "nguu-talk" : state === "thinking" ? "nguu-think" : "nguu-breathe";
  const src = size > 64 ? "/nguu/avatar.webp" : "/nguu/avatar-sm.webp";
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {mode === "roast" && size >= 40 && (
        <>
          <span className="nguu-steam absolute -top-1 left-[22%]" style={{ fontSize: size * 0.22 }}>💢</span>
          <span className="nguu-steam absolute -top-1 right-[18%]" style={{ fontSize: size * 0.18, animationDelay: ".7s" }}>🔥</span>
        </>
      )}
      <span className={`block h-full w-full origin-bottom ${motion}`}>
        <span className={`relative block h-full w-full overflow-hidden rounded-full bg-amber-100 ${mode === "roast" ? "nguu-heat" : "ring-2 ring-amber-300/70"}`}>
          <img src={src} alt="" width={size} height={size} className="h-full w-full object-cover" draggable={false} />
          <span className="nguu-glint pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
        </span>
      </span>
      {state === "thinking" && (
        <span className="absolute -right-1 -top-1 inline-flex gap-0.5 rounded-full bg-surface px-1.5 py-1 shadow ring-1 ring-slate-200">
          {[0, 1, 2].map((i) => <i key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
        </span>
      )}
    </span>
  );
}
