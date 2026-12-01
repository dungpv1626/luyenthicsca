"use client";
import { useFormStatus } from "react-dom";

/** Nút gửi biểu mẫu có phản hồi tức thì: hiện vòng xoay và khóa nút khi máy chủ đang xử lý (tránh bấm nhiều lần). */
/** Có `name`/`value` khi một biểu mẫu có nhiều nút gửi (vd. 10 hay 20 câu): chỉ nút được bấm hiện vòng xoay. */
export function SubmitButton({ children, pendingText = "Đang xử lý…", className = "btn", disabled = false, name, value }: { children: React.ReactNode; pendingText?: string; className?: string; disabled?: boolean; name?: string; value?: string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!name || data?.get(name) === value);
  return (
    <button type="submit" name={name} value={value} disabled={pending || disabled} aria-busy={mine} className={`${className} ${pending ? "!cursor-wait" : ""}`}>
      {mine ? <><span className="spinner" aria-hidden="true" />{pendingText}</> : children}
    </button>
  );
}
