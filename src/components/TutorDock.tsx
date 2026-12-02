"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { TutorChat } from "./TutorChat";
import { NguuAvatar } from "./NguuAvatar";

const SUGGEST = ["Giải thích định lý Vi-ét", "Công thức tính gia tốc và ví dụ", "Cách cân bằng phương trình hóa học", "“函数” và “方程” khác nhau thế nào?"];

/**
 * Thẻ "AI" nổi ở mép phải: mở khung Gia sư AI ở mọi trang mà không rời trang đang học.
 * Ẩn trong phòng thi (data-chrome bị ẩn khi html[data-exam]) và ở quản trị; cuộc trò chuyện giữ nguyên khi chuyển trang.
 */
export function TutorDock({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // chỉ dựng khung chat sau lần mở đầu, rồi giữ để không mất hội thoại
  const panel = useRef<HTMLDivElement>(null);
  const tab = useRef<HTMLButtonElement>(null);

  // đóng khung thì dừng giọng đọc
  // đóng khung thì dừng giọng đọc; mở khung thì lấy lại số lượt và chế độ (có thể đã đổi tài khoản / gói)
  useEffect(() => { window.dispatchEvent(new Event(open ? "nguu-refresh" : "nguu-stop")); }, [open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); tab.current?.focus(); } };
    document.addEventListener("keydown", esc);
    panel.current?.querySelector<HTMLElement>("input, a, button")?.focus();
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  if (path.startsWith("/thi/") || path.startsWith("/admin") || path === "/gia-su") return null;

  return (
    <>
      <button
        ref={tab}
        type="button"
        aria-expanded={open}
        aria-controls="tutor-dock"
        aria-label="Mở Ngưu AI, gia sư AI"
        title="Ngưu AI · Gia sư AI"
        onClick={() => { setMounted(true); setOpen(!open); }}
        className={`fixed right-0 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-2 rounded-l-2xl bg-red-500 px-3 py-5 text-white shadow-xl shadow-red-500/30 transition hover:pr-4 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 ${open ? "pointer-events-none opacity-0" : ""}`}
      >
        <NguuAvatar size={40} />
        <span className="text-sm font-extrabold tracking-widest [writing-mode:vertical-rl]">Ngưu AI</span>
      </button>

      {open && <div className="fixed inset-0 z-40 bg-ink/20 sm:hidden" onMouseDown={() => setOpen(false)} aria-hidden="true" />}
      <div
        ref={panel}
        id="tutor-dock"
        role="dialog"
        aria-label="Gia sư AI"
        hidden={!open}
        className="fixed inset-x-0 bottom-0 top-16 z-50 flex flex-col rounded-t-3xl border border-slate-200 bg-surface shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-auto sm:h-[min(36rem,calc(100vh-6rem))] sm:w-[24rem] sm:rounded-3xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0 flex-1"><p className="font-bold leading-tight">Gia sư AI</p><p className="text-xs text-muted">Toán · Vật lý · Hóa học · Tiếng Trung</p></div>
          {signedIn && <Link href="/gia-su" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-text hover:bg-brand-soft">Mở toàn trang</Link>}
          <button type="button" onClick={() => { setOpen(false); tab.current?.focus(); }} aria-label="Đóng Gia sư AI" className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100"><Icon name="x" className="h-4 w-4" /></button>
        </div>
        {signedIn ? (
          mounted && <TutorChat dock suggestions={SUGGEST} />
        ) : (
          <div className="grid flex-1 place-items-center p-6 text-center text-sm">
            <div className="space-y-3">
              <NguuAvatar size={96} className="mx-auto" />
              <p><b>Ngưu AI</b> có hai chế độ: Nghiêm túc và Cợt nhả · Bố Đời. Đăng nhập để hỏi về bài tập, khái niệm và từ vựng. Tài khoản miễn phí có 3 lượt hỏi mỗi ngày.</p>
              <Link href={`/dang-nhap?next=${encodeURIComponent(path)}`} className="btn">Đăng nhập</Link>
              <p className="text-xs text-muted">Chưa có tài khoản? <Link href="/dang-ky" className="font-semibold text-brand-text">Đăng ký miễn phí</Link></p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
