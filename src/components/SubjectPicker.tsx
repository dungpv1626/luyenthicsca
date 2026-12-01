"use client";
import { useState } from "react";
import { SubmitButton } from "./SubmitButton";

/** Chọn đúng `count` môn cho gói Basic; nút mua chỉ bật khi đã chọn đủ. Server vẫn kiểm tra lại (pickSubjects). */
export function SubjectPicker({ planKey, count, options, label, className }: { planKey: string; count: number; options: { value: string; label: string }[]; label: string; className: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const full = picked.length >= count;
  const toggle = (v: string) => setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : p.length < count ? [...p, v] : p));
  return (
    <>
      <fieldset>
        <legend className="label">Chọn {count} môn <span className="font-normal text-muted">({picked.length}/{count})</span></legend>
        <div className="grid grid-cols-2 gap-1.5">
          {options.map((o) => {
            const on = picked.includes(o.value), id = `${planKey}-${o.value}`;
            return (
              <label key={o.value} htmlFor={id} className={`flex min-h-[2.5rem] cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-sm ${on ? "border-brand bg-brand-soft font-semibold text-brand-text" : "border-slate-200"} ${!on && full ? "opacity-50" : ""}`}>
                <input id={id} type="checkbox" name="subjects" value={o.value} checked={on} disabled={!on && full} onChange={() => toggle(o.value)} className="h-4 w-4 accent-[var(--color-brand)]" />
                {o.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <SubmitButton className={className} disabled={!full} pendingText="Đang tạo đơn…">{full ? label : `Chọn thêm ${count - picked.length} môn`}</SubmitButton>
    </>
  );
}
