"use client";
import { useEffect } from "react";

/** Phím tắt cho màn duyệt: A = duyệt, R = loại (đưa con trỏ vào ô lý do), S = bỏ qua, E = sửa, 1–4 = chọn đáp án đúng A–D. Không kích hoạt khi đang gõ. */
export function ReviewHotkeys({ skipHref, editHref, canApprove }: { skipHref: string; editHref: string; canApprove: boolean }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // Bỏ qua khi đang gõ chữ (ô văn bản, chọn danh sách); ô chọn đáp án (radio) vẫn dùng được phím tắt.
      const typing = !!t && (/^(textarea|select)$/i.test(t.tagName) || (t.tagName === "INPUT" && !/^(radio|checkbox)$/i.test((t as HTMLInputElement).type)));
      if (e.ctrlKey || e.metaKey || e.altKey || typing) return;
      const k = e.key.toLowerCase();
      if (k === "a" && canApprove) { e.preventDefault(); document.querySelector<HTMLButtonElement>('button[name=decision][value=approve]')?.click(); }
      else if (k === "r") { e.preventDefault(); const n = document.querySelector<HTMLTextAreaElement>("textarea[name=note]"); if (n?.value.trim()) document.querySelector<HTMLButtonElement>('button[name=decision][value=reject]')?.click(); else n?.focus(); }
      else if (["1", "2", "3", "4"].includes(k)) { e.preventDefault(); const r = document.querySelector<HTMLInputElement>(`input[name=correct][value=${"ABCD"[Number(k) - 1]}]`); if (r) r.checked = true; }
      else if (k === "s") { e.preventDefault(); location.assign(skipHref); }
      else if (k === "e") { e.preventDefault(); location.assign(editHref); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [skipHref, editHref, canApprove]);
  return null;
}
