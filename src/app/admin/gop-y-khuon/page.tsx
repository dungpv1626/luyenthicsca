import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { SUBJECTS, type Subject } from "@/lib/constants";
import { subjectScope } from "@/lib/reviewer";
import { TEMPLATES } from "@/lib/templates/index.ts";
import { FEEDBACK_STATUS, OPEN_STATUSES, type FeedbackStatus } from "@/lib/template-feedback";

export const metadata = { title: "Góp ý sửa khuôn – Quản trị" };

const TONE = { warn: "!bg-warning-bg !text-warning", info: "!bg-brand-soft !text-brand-text", ok: "!bg-success-bg !text-success", bad: "!bg-danger-bg !text-danger", muted: "!bg-slate-100 !text-slate-600" } as const;
// Việc cần người làm lên trước
const ORDER: FeedbackStatus[] = ["proposed", "needs_human", "approved", "reverting", "pending", "drafting", "applied", "reverted", "cancelled"];

export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const me = await requireAdmin("questions");
  const { v = "open" } = await searchParams;
  const scope = await subjectScope(me);
  let q = adminDb().from("template_feedback").select("id, template_key, subject, status, note, revision, author, created_at, updated_at").order("updated_at", { ascending: false }).limit(200);
  if (scope) q = q.in("subject", scope);
  q = v === "all" ? q : q.in("status", OPEN_STATUSES);
  const { data } = await q;
  const rows = (data ?? []).sort((a, b) => ORDER.indexOf(a.status as FeedbackStatus) - ORDER.indexOf(b.status as FeedbackStatus));
  const authors = [...new Set(rows.map((r) => r.author))];
  const { data: ppl } = authors.length ? await adminDb().from("profiles").select("id, full_name").in("id", authors) : { data: [] as { id: string; full_name: string }[] };
  const name = new Map((ppl ?? []).map((p) => [p.id, p.full_name]));
  const tpl = new Map(TEMPLATES.map((t) => [t.key, t]));
  const tab = (key: string, label: string) => <Link href={key === "open" ? "/admin/gop-y-khuon" : "/admin/gop-y-khuon?v=all"} aria-current={v === key ? "page" : undefined} className={`inline-flex min-h-[2.25rem] items-center rounded-lg px-3 text-sm font-semibold ${v === key ? "bg-brand text-white" : "border border-slate-200 bg-surface hover:border-brand hover:text-brand-text"}`}>{label}</Link>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Góp ý sửa khuôn</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Giáo viên góp ý trên trang biến thể của khuôn. AI soạn bản sửa và gửi câu mẫu trước/sau; giáo viên đúng môn bấm <b>Áp dụng</b> hoặc <b>Chưa ổn</b>. Mục <b>Chờ giáo viên xem</b> cần bạn xử lý trước.</p>
      </div>
      <div className="flex gap-2">{tab("open", "Đang mở")}{tab("all", "Tất cả")}</div>
      {!rows.length ? <p className="card text-sm text-slate-600">{v === "all" ? "Chưa có góp ý nào." : "Không có góp ý nào đang mở."}</p> : (
        <ul className="card divide-y divide-slate-100 !p-0">
          {rows.map((r) => {
            const t = tpl.get(r.template_key), st = FEEDBACK_STATUS[r.status as FeedbackStatus];
            return (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-72">
                  <p className="font-semibold text-ink">{t ? `${t.topic} › ${t.subtopic}` : r.template_key} <span className="font-normal text-muted">· {(SUBJECTS[r.subject as Subject] ?? r.subject).split(" (")[0]}</span></p>
                  <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-sm text-slate-600">{r.note}</p>
                  <p className="mt-0.5 text-xs text-muted">{name.get(r.author) ?? "—"} · {new Date(r.created_at).toLocaleDateString("vi-VN")}{r.revision > 0 && ` · sửa lần ${r.revision + 1}`}</p>
                </div>
                <span className={`chip ${TONE[st.tone]}`}>{st.label}</span>
                <Link href={`/admin/templates/${encodeURIComponent(r.template_key)}#gop-y`} className={r.status === "proposed" ? "btn" : "btn-outline"}>{r.status === "proposed" ? "Xem đề xuất" : "Mở"} →</Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
