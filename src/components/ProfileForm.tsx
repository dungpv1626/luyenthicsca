"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { updateProfileAction, type ProfileState } from "@/app/profile-actions";
import { AUDIENCES } from "@/lib/constants";
import { SubmitButton } from "./SubmitButton";

type Init = { full_name: string; phone: string; audience: string; target: string; exam_date: string; avatar_url: string | null };

/** Thu nhỏ ảnh về 256×256 (cắt giữa), xuất WEBP: ảnh chụp điện thoại vài MB còn khoảng 20–40 KB. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), size = 256;
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/webp", 0.85));
}

export function ProfileForm({ email, initial }: { email: string; initial: Init }) {
  const [state, action] = useActionState<ProfileState, FormData>(updateProfileAction, null);
  const [preview, setPreview] = useState<string | null>(initial.avatar_url);
  const [removed, setRemoved] = useState(false);
  const [imgErr, setImgErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const blobRef = useRef<Blob | null>(null);

  async function pick(f: File | undefined) {
    setImgErr("");
    if (!f) return;
    if (!/^image\//.test(f.type)) { setImgErr("Hãy chọn một tệp ảnh."); return; }
    try {
      const b = await shrink(f);
      blobRef.current = b; setRemoved(false);
      setPreview(URL.createObjectURL(b));
    } catch { setImgErr("Không đọc được ảnh này, thử ảnh khác nhé."); }
  }

  const initialLetter = (initial.full_name.trim()[0] ?? email[0] ?? "?").toUpperCase();

  return (
    <form
      action={(fd) => {
        fd.delete("avatar_file");
        if (blobRef.current) fd.set("avatar", new File([blobRef.current], "avatar.webp", { type: "image/webp" }));
        if (removed) fd.set("remove_avatar", "1");
        return action(fd);
      }}
      className="card mx-auto max-w-2xl space-y-5"
    >
      <div className="flex flex-wrap items-center gap-4">
        {preview && !removed
          ? <img src={preview} alt="Ảnh đại diện" className="h-20 w-20 rounded-full object-cover ring-2 ring-brand/30" />
          : <span className="grid h-20 w-20 place-items-center rounded-full bg-brand-soft text-3xl font-black text-brand-text">{initialLetter}</span>}
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-outline !py-2 text-sm">Chọn ảnh đại diện</button>
            {preview && !removed && <button type="button" onClick={() => { setRemoved(true); blobRef.current = null; }} className="rounded-full px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-bg">Gỡ ảnh</button>}
          </div>
          <p className="text-xs text-muted">JPG, PNG hoặc WEBP. Ảnh được cắt vuông và thu nhỏ trước khi tải lên.</p>
          {imgErr && <p className="text-xs text-danger">{imgErr}</p>}
        </div>
        <input ref={fileRef} type="file" name="avatar_file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="pf-name">Họ và tên</label>
          <input id="pf-name" name="full_name" required minLength={2} maxLength={80} defaultValue={initial.full_name} className="input" autoComplete="name" />
          <p className="mt-1 text-xs text-muted">Ngưu AI gọi bạn bằng tên (chữ cuối của họ tên).</p>
        </div>
        <div><label className="label" htmlFor="pf-email">Email đăng nhập</label><input id="pf-email" value={email} readOnly className="input !bg-mist text-muted" /></div>
        <div><label className="label" htmlFor="pf-phone">Số điện thoại</label><input id="pf-phone" name="phone" inputMode="tel" maxLength={15} defaultValue={initial.phone} className="input" autoComplete="tel" /></div>
        <div>
          <label className="label" htmlFor="pf-aud">Bạn đang là</label>
          <select id="pf-aud" name="audience" defaultValue={initial.audience} className="input"><option value="">— Chọn —</option>{Object.entries(AUDIENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label" htmlFor="pf-date">Ngày thi CSCA dự kiến</label><input id="pf-date" name="exam_date" type="date" defaultValue={initial.exam_date} className="input" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="pf-target">Mục tiêu</label><input id="pf-target" name="target" maxLength={160} defaultValue={initial.target} placeholder="vd: Toán ≥ 80, vào Đại học Chiết Giang" className="input" /></div>
      </div>

      {state?.error && <p role="alert" className="rounded-xl bg-danger-bg p-3 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-xl bg-success-bg p-3 text-sm text-success">Đã lưu thông tin cá nhân.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/doi-mat-khau" className="text-sm font-semibold text-brand-text hover:underline">Đổi mật khẩu</Link>
        <SubmitButton className="btn" pendingText="Đang lưu…">Lưu thay đổi</SubmitButton>
      </div>
    </form>
  );
}
