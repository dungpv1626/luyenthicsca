"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import type { Stage } from "@/lib/journey";

type J = { stages: Stage[]; currentIndex: number; doneCount: number; allDone: boolean; examDays: number | null };
const STATUS = { done: "Đã đi", current: "Đang đi", todo: "Sắp đi" } as const;

/** Mỗi chặng một màu ghim (như bản đồ chỉ đường); chặng sắp đi được làm nhạt. */
const COLORS = ["#14b8a6", "#3b82f6", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899"];
const colorOf = (i: number) => COLORS[i % COLORS.length];

// ---- hình học bản đồ (đơn vị viewBox 1200 × 490, chừa chỗ trên cho ghim và dưới cho nhãn): đường uốn lượn đi lên dần, ghim xen kẽ thấp/cao ----
const W = 1200, H = 490;
const START = { x: 0, y: 420 }, END = { x: W, y: 130 };
const pointOf = (i: number) => ({ x: 110 + i * 190, y: [370, 225, 350, 200, 320, 170][i % 6] });
type P = { x: number; y: number };
/** Nối các điểm bằng đường cong ngang (tiếp tuyến nằm ngang tại mỗi ghim) để chữ dưới ghim không đè lên đường. */
const roadPath = (pts: P[]) => pts.slice(1).reduce((d, b, k) => { const a = pts[k], dx = (b.x - a.x) / 2; return `${d} C ${a.x + dx} ${a.y} ${b.x - dx} ${b.y} ${b.x} ${b.y}`; }, `M ${pts[0].x} ${pts[0].y}`);

function Card({ s, i, showcase = false }: { s: Stage; i: number; showcase?: boolean }) {
  const pct = s.progress.total ? Math.round((s.progress.done / s.progress.total) * 100) : 0;
  const c = colorOf(i);
  return (
    <article className="w-full rounded-2xl border border-slate-200 bg-surface p-4 text-left shadow-sm" style={{ borderTop: `4px solid ${c}` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider" style={{ color: c }}>Chặng {s.no}</span>
        <span className={`chip ${s.status === "done" ? "!bg-success-bg !text-success" : s.status === "current" ? "" : "!bg-slate-100 !text-muted"}`}>{STATUS[s.status]}</span>
      </div>
      <h3 className="mt-1 font-extrabold leading-snug text-navy">{s.title}</h3>
      <p className="mt-1 text-sm text-slate-600">{s.desc}</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Tiến độ chặng ${s.no}`}>
        <span className="block h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: c }} />
      </div>
      <p className="mt-1 text-xs font-semibold text-muted">{s.progress.label}</p>
      {s.status !== "done" && (
        <ul className="mt-2 space-y-1 text-sm">
          {s.items.slice(0, 3).map((x) => (
            <li key={x.text} className={`flex items-start gap-1.5 ${x.done ? "text-success" : "text-slate-700"}`}>
              <span aria-hidden="true" className="mt-0.5 shrink-0">{x.done ? "✓" : "○"}</span><span>{x.text}</span>
            </li>
          ))}
        </ul>
      )}
      {!showcase && <div className="mt-3">
        {s.status === "current" ? <Link href={s.cta.href} className="btn w-full">{s.cta.label} <Icon name="arrow" className="h-4 w-4" /></Link>
          : <Link href={s.cta.href} className="inline-flex min-h-[2.5rem] items-center text-sm font-semibold text-brand-text hover:underline">{s.status === "done" ? "Làm thêm" : "Xem chặng này"} →</Link>}
      </div>}
    </article>
  );
}

/** Ghim bản đồ: đã đi = có dấu ✓, đang đi = số chặng + vòng sáng, sắp đi = nhạt màu. */
function Pin({ s, i, size = 44 }: { s: Stage; i: number; size?: number }) {
  const c = colorOf(i), todo = s.status === "todo";
  return (
    <svg viewBox="-22 -58 44 60" width={size} height={size * 60 / 44} aria-hidden="true" className={`drop-shadow-md ${todo ? "opacity-60 saturate-50" : ""}`}>
      <path d="M0 0 C -5 -12 -20 -22 -20 -37 A 20 20 0 1 1 20 -37 C 20 -22 5 -12 0 0 Z" fill={c} stroke="#fff" strokeWidth="2" />
      <circle cx="0" cy="-37" r="13" fill="#fff" />
      {s.status === "done"
        ? <path d="M-6 -37 l4 4 l8 -9" fill="none" stroke={c} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        : <text x="0" y="-32.5" textAnchor="middle" fontSize="13" fontWeight="800" fill={todo ? "#64748b" : c}>{s.no}</text>}
    </svg>
  );
}

/**
 * Hành trình ôn thi dạng bản đồ chỉ đường: con đường uốn lượn qua 6 chặng, đoạn đã đi được tô màu và có vạch chạy,
 * chặng đang đi có vòng sáng và nhãn "Bạn ở đây". Rê chuột / chạm / Tab tới ghim nào thì ghim đó nhảy lên,
 * vầng sáng trên bản đồ trượt tới và thẻ chi tiết bên dưới đổi theo chặng đó. Điện thoại: con đường dọc.
 */
export function JourneyPipeline({ journey, showcase = false }: { journey: J; showcase?: boolean }) {
  const { stages, currentIndex, doneCount, allDone, examDays } = journey;
  const n = stages.length, cur = stages[currentIndex];
  const [sel, setSel] = useState(currentIndex);
  // Bản minh họa (trang chủ): tự đi lần lượt qua các chặng cho tới khi người xem tự rê chuột / chạm; tắt khi giảm chuyển động.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!showcase || touched || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setSel((k) => (k + 1) % n), 2800);
    return () => clearInterval(t);
  }, [showcase, touched, n]);
  const pick = (i: number) => { setTouched(true); setSel(i); };
  const pts = stages.map((_, i) => pointOf(i));
  const full = roadPath([START, ...pts, END]);
  const walked = roadPath(allDone ? [START, ...pts, END] : [START, ...pts.slice(0, currentIndex + 1)]);
  const sp = pts[sel] ?? pts[0];
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <section aria-labelledby="journey-title" className="card !p-4 sm:!p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {showcase ? (
          <div className="max-w-2xl">
            <p className="eyebrow">Your journey</p>
            <h2 id="journey-title" className="mt-2 text-3xl font-extrabold leading-tight text-navy sm:text-4xl">6 chặng từ bài thi đầu tiên đến ngày thi</h2>
            <p className="mt-2 text-slate-600">Mỗi học viên có một bản đồ riêng: hệ thống tự đánh dấu chặng đã đi, chặng đang đi và chỉ việc cần làm tiếp. Dưới đây là ví dụ hành trình của một học viên.</p>
          </div>
        ) : <div>
          <p className="eyebrow">Hành trình ôn thi</p>
          <h2 id="journey-title" className="text-xl font-extrabold text-navy">{allDone ? "Bạn đã về đích mọi chặng" : `Bạn đang ở chặng ${cur.no}: ${cur.title}`}</h2>
          <p className="mt-1 text-sm text-slate-600">Đã đi <b>{doneCount}/{n}</b> chặng{!allDone && <>. Còn <b>{n - doneCount}</b> chặng nữa tới đích</>}.</p>
        </div>}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-gradient-to-r from-emerald-400 to-blue-500" />Đã đi</span>
          <span className="inline-flex items-center gap-1.5"><span className="relative h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-brand/25" />Đang đi</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-slate-700" />Sắp đi</span>
          {showcase && <Link href="/quick-test" className="btn ml-1">Bắt đầu chặng 1 miễn phí <Icon name="arrow" className="h-4 w-4" /></Link>}
          {examDays != null && examDays >= 0 && <span className="chip !px-3 !py-1.5 text-sm"><Icon name="clock" className="mr-1 h-4 w-4" />Còn {examDays} ngày đến kỳ thi</span>}
        </div>
      </div>

      {/* Máy tính bảng / máy tính: bản đồ ngang */}
      <div className="mt-5 hidden md:block">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-soft via-surface to-success-bg" style={{ aspectRatio: `${W} / ${H}` }} onMouseLeave={() => { if (!showcase) setSel(currentIndex); }}>
          <div aria-hidden="true" className="dots absolute inset-0 opacity-60" />
          {/* vầng sáng trượt theo ghim đang xem (hiệu ứng "bản đồ nhảy tới") */}
          <div aria-hidden="true" className="pointer-events-none absolute h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl transition-all duration-500 ease-out"
            style={{ left: pct(sp.x, W), top: pct(sp.y - 30, H), background: `radial-gradient(circle, ${colorOf(sel)}55, transparent 70%)` }} />
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="jr-walked" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#34d399" /><stop offset="1" stopColor="#3b82f6" /></linearGradient>
            </defs>
            <path d={full} fill="none" stroke="#0f172a" strokeOpacity=".12" strokeWidth="48" strokeLinecap="round" transform="translate(0 8)" />
            <path d={full} fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="44" strokeLinecap="round" />
            <path d={full} fill="none" stroke="#334155" strokeWidth="36" strokeLinecap="round" />
            <path d={full} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="3" strokeDasharray="16 14" />
            <path d={walked} fill="none" stroke="url(#jr-walked)" strokeWidth="36" strokeLinecap="round" />
            <path d={walked} fill="none" stroke="#fff" strokeWidth="3.5" strokeDasharray="18 12" className="road-run" />
            {/* cờ đích */}
            <g transform={`translate(${END.x - 40} ${END.y - 26})`}>
              <path d="M0 0 V-46" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
              <path d="M0 -46 H26 L20 -38 L26 -30 H0 Z" fill={allDone ? "#10b981" : "#ef4444"} />
            </g>
          </svg>

          {stages.map((s, i) => {
            const p = pts[i], on = sel === i, isCur = i === currentIndex && !allDone;
            return (
              <div key={s.key} className="absolute" style={{ left: pct(p.x, W), top: pct(p.y, H) }}>
                {isCur && <span aria-hidden="true" className="pin-pulse absolute left-0 top-0 h-10 w-10 rounded-full" style={{ background: colorOf(i) }} />}
                <button type="button" onMouseEnter={() => pick(i)} onFocus={() => pick(i)} onClick={() => pick(i)}
                  aria-pressed={on} aria-current={isCur ? "step" : undefined}
                  aria-label={`Chặng ${s.no}: ${s.title}, ${STATUS[s.status]}`}
                  className={`absolute bottom-0 left-0 -translate-x-1/2 origin-bottom rounded-full transition-transform duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 ${on ? "scale-125" : "hover:scale-110"}`}>
                  <span key={on ? "on" : "off"} className={`block ${on ? "hop" : ""}`}><Pin s={s} i={i} /></span>
                </button>
                {isCur && (
                  <span aria-hidden="true" className="float pointer-events-none absolute bottom-[5.3rem] left-0 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-navy-deep px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
                    <Icon name="send" className="h-3.5 w-3.5" />{showcase ? "Đang ở đây" : "Bạn ở đây"}
                  </span>
                )}
                <span aria-hidden="true" className={`pointer-events-none absolute left-0 top-5 w-28 -translate-x-1/2 rounded-xl px-2 py-1 text-center leading-tight shadow-sm transition lg:w-36 ${on ? "bg-surface ring-2" : "bg-surface/85"}`} style={on ? { ["--tw-ring-color" as string]: colorOf(i) } : undefined}>
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider" style={{ color: colorOf(i) }}>Chặng {s.no} · {STATUS[s.status]}</span>
                  <span className={`block text-[11px] font-bold lg:text-xs ${s.status === "todo" ? "text-muted" : "text-navy"}`}>{s.title}</span>
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_16rem]">
          <div key={sel} className="page-in"><Card s={stages[sel]} i={sel} showcase={showcase} /></div>
          <ol className="hidden space-y-1.5 lg:block" aria-label="Các chặng">
            {stages.map((s, i) => (
              <li key={s.key}>
                <button type="button" onMouseEnter={() => pick(i)} onFocus={() => pick(i)} onClick={() => pick(i)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${sel === i ? "bg-surface shadow ring-1 ring-slate-200" : "hover:bg-surface/70"}`}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: colorOf(i), opacity: s.status === "todo" ? 0.5 : 1 }}>{s.status === "done" ? "✓" : s.no}</span>
                  <span className={`min-w-0 flex-1 truncate font-semibold ${s.status === "todo" ? "text-muted" : "text-ink"}`}>{s.title}</span>
                  <span className={`text-[11px] font-bold ${s.status === "done" ? "text-success" : s.status === "current" ? "text-brand-text" : "text-muted"}`}>{STATUS[s.status]}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Điện thoại: con đường dọc */}
      <ol className="mt-5 md:hidden">
        {stages.map((s, i) => {
          const walkedSeg = allDone || i < currentIndex;
          return (
            <li key={s.key} className="relative flex gap-3" aria-current={i === currentIndex ? "step" : undefined}>
              <div className="relative flex w-11 shrink-0 flex-col items-center">
                <Pin s={s} i={i} size={34} />
                {i < n - 1 && (
                  <span aria-hidden="true" className={`relative -mt-1 w-3 flex-1 rounded-full ${walkedSeg ? "bg-gradient-to-b from-emerald-400 to-blue-500" : "bg-slate-700"}`}>
                    <span className="absolute inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-[repeating-linear-gradient(to_bottom,#fff_0_6px,transparent_6px_12px)] opacity-70" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 pb-4">
                {i === currentIndex && !allDone && <p className="mb-1 flex items-center gap-1 text-xs font-bold text-brand-text"><span className="float"><Icon name="send" className="h-4 w-4" /></span>{showcase ? "Đang ở đây" : "Bạn ở đây"}</p>}
                {showcase ? (
                  <div className="pt-1">
                    <p className="text-xs font-bold uppercase tracking-wider" style={{ color: colorOf(i) }}>Chặng {s.no} · {STATUS[s.status]}</p>
                    <p className="font-extrabold text-navy">{s.title}</p>
                    <p className="text-sm text-slate-600">{s.desc}</p>
                  </div>
                ) : <Card s={s} i={i} />}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Bản thu nhỏ cho dashboard: dãy ghim các chặng + chặng đang đi, bấm để xem lộ trình. */
export function JourneyMini({ journey }: { journey: J }) {
  const { stages, currentIndex, doneCount, allDone } = journey;
  return (
    <Link href="/lo-trinh" className="card card-hover flex flex-wrap items-center gap-x-4 gap-y-2" aria-label={`Hành trình ôn thi: đã đi ${doneCount}/${stages.length} chặng, xem chi tiết`}>
      <ol className="flex items-center" aria-hidden="true">
        {stages.map((s, i) => (
          <li key={s.key} className="flex items-center">
            <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-extrabold text-white ${s.status === "current" ? "ring-4 ring-brand/25" : ""}`} style={{ background: colorOf(i), opacity: s.status === "todo" ? 0.45 : 1 }}>{s.status === "done" ? "✓" : s.no}</span>
            {i < stages.length - 1 && <span className={`h-1 w-3 sm:w-5 ${s.status === "done" ? "bg-gradient-to-r from-emerald-400 to-blue-500" : "bg-slate-200"}`} />}
          </li>
        ))}
      </ol>
      <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-extrabold text-navy">{allDone ? "Bạn đã về đích mọi chặng" : `Chặng ${stages[currentIndex].no}: ${stages[currentIndex].title}`}</p><p className="text-xs text-muted">Đã đi {doneCount}/{stages.length} chặng · bấm để xem lộ trình</p></div>
      <Icon name="arrow" className="h-5 w-5 text-brand" />
    </Link>
  );
}
