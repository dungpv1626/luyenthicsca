import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { SUBJECTS, DIFFICULTY, money, type Subject } from "@/lib/constants";
import { sourceLabel, type Attribution } from "@/lib/attribution";

type Daily = { day: string; signups: number; attempts: number; revenue: number };
type QStat = { id: string; subject: string; topic: string; difficulty: string; shown: number; correct: number };

function Bars({ data, pick, color = "bg-brand" }: { data: Daily[]; pick: (d: Daily) => number; color?: string }) {
  const max = Math.max(1, ...data.map(pick));
  return <div className="flex h-24 items-end gap-0.5">{data.map((d) => <div key={d.day} title={`${d.day}: ${pick(d)}`} className={`flex-1 rounded-t ${color}`} style={{ height: `${Math.max(2, (pick(d) / max) * 100)}%`, opacity: pick(d) ? 1 : 0.2 }} />)}</div>;
}

export const metadata = { title: "Phân tích – Quản trị" };

export default async function Page() {
  await requireAdmin("analytics");
  const db = adminDb();
  const [{ data: daily }, { data: f }, { data: qs }] = await Promise.all([db.rpc("admin_daily_stats", { days: 30 }), db.rpc("admin_funnel"), db.rpc("admin_question_stats")]);
  // nguồn đăng ký 30 ngày: theo nguồn (utm/giới thiệu) và theo trang đích; chịu được việc cột chưa có
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: prof } = await db.from("profiles").select("id, signup_source").gte("created_at", since).limit(5000);
  const uids = (prof ?? []).map((p) => p.id as string);
  const [{ data: att }, { data: ord }] = uids.length ? await Promise.all([db.from("attempts").select("user_id").in("user_id", uids).not("submitted_at", "is", null).limit(20000), db.from("orders").select("user_id").in("user_id", uids).eq("status", "paid").limit(5000)]) : [{ data: [] }, { data: [] }];
  const tookSet = new Set((att ?? []).map((a) => a.user_id as string)), paidSet = new Set((ord ?? []).map((o) => o.user_id as string));
  const group = (key: (a: Attribution | null) => string) => { const m = new Map<string, { n: number; took: number; paid: number }>(); for (const p of prof ?? []) { const k = key((p.signup_source as Attribution | null) ?? null); const r = m.get(k) ?? { n: 0, took: 0, paid: 0 }; r.n++; if (tookSet.has(p.id as string)) r.took++; if (paidSet.has(p.id as string)) r.paid++; m.set(k, r); } return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10); };
  const bySource = group(sourceLabel), byLanding = group((a) => (a?.lp ? a.lp.split("?")[0] : "Không rõ"));
  // Gia sư AI: lượt hỏi theo ngày (tutor_usage) và chi phí ước tính (ai_spend, nhãn "Gia sư AI", ghi từ 01/12/2026)
  const [{ data: tu }, { data: spend }] = await Promise.all([
    db.from("tutor_usage").select("user_id, day, count").gte("day", since.slice(0, 10)).limit(20000),
    db.from("ai_spend").select("usd, label").like("label", "Gia sư AI%").gte("created_at", since).limit(50000),
  ]);
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  const tuRows = (tu ?? []) as { user_id: string; day: string; count: number }[];
  const turns30 = tuRows.reduce((n, r) => n + r.count, 0), users30 = new Set(tuRows.map((r) => r.user_id)).size;
  const today = tuRows.filter((r) => r.day === todayStr);
  const turnsToday = today.reduce((n, r) => n + r.count, 0);
  const usd30 = (spend ?? []).reduce((n, r) => n + Number(r.usd), 0), paidCalls = (spend ?? []).length, roastCalls = (spend ?? []).filter((r) => r.label !== "Gia sư AI").length;
  const tutorDays = new Map<string, number>(); for (const r of tuRows) tutorDays.set(r.day, (tutorDays.get(r.day) ?? 0) + r.count);
  const topToday = [...today].sort((a, b) => b.count - a.count).slice(0, 5);
  const { data: topNames } = topToday.length ? await db.from("profiles").select("id, full_name").in("id", topToday.map((r) => r.user_id)) : { data: [] as { id: string; full_name: string }[] };
  const nameOf = new Map((topNames ?? []).map((p) => [p.id as string, p.full_name as string]));
  const d = ((daily ?? []) as Daily[]).map((x) => ({ ...x, revenue: Number(x.revenue) }));
  const funnel = (f as { signups: number; took_test: number; paid: number; returned: number }[] | null)?.[0] ?? { signups: 0, took_test: 0, paid: 0, returned: 0 };
  const sum = (k: keyof Daily) => d.reduce((s, x) => s + Number(x[k]), 0);
  const steps = [["Đăng ký", funnel.signups], ["Đã thi", funnel.took_test], ["Đã mua", funnel.paid], ["Quay lại (≥2 ngày)", funnel.returned]] as const;
  const stats = ((qs ?? []) as QStat[]).filter((q) => q.shown >= 3).map((q) => ({ ...q, acc: Math.round((q.correct / q.shown) * 100) }));
  // gợi ý rà soát: câu "Dễ" mà đa số sai, hoặc câu "Khó" mà gần như ai cũng đúng
  const flagged = stats.filter((q) => (q.difficulty === "easy" && q.acc < 40) || (q.difficulty === "hard" && q.acc > 85) || q.acc < 15);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Phân tích <span className="text-sm font-normal text-muted">30 ngày gần nhất</span></h1>
      <div className="grid gap-4 md:grid-cols-3">
        {([["Đăng ký mới", sum("signups"), (x: Daily) => x.signups, "bg-brand"], ["Bài thi đã nộp", sum("attempts"), (x: Daily) => x.attempts, "bg-amber-500"], ["Doanh thu", money(sum("revenue")), (x: Daily) => x.revenue, "bg-emerald-500"]] as const).map(([l, v, p, c]) => (
          <div key={l} className="card"><p className="text-sm text-muted">{l}</p><p className="text-2xl font-black">{v}</p><div className="mt-3"><Bars data={d} pick={p} color={c} /></div></div>
        ))}
      </div>
      <section className="card"><h2 className="mb-1 font-bold">Gia sư AI <span className="text-sm font-normal text-muted">lượt hỏi của học viên, 30 ngày</span></h2>
        <p className="mb-3 text-sm text-muted">Mỗi câu hỏi gửi đi là 1 lượt (lỗi hệ thống được trả lại lượt). Chi phí ước tính theo số token, ghi từ khi bật đo lường; tổng mọi khoản AI xem bằng <code>scripts/ai-ledger.mjs</code>.</p>
        <div className="grid gap-4 sm:grid-cols-4">
          {([["Lượt hỏi hôm nay", turnsToday, `${today.length} học viên`], ["Lượt hỏi 30 ngày", turns30, `${users30} học viên, TB ${users30 ? (turns30 / users30).toFixed(1) : 0} lượt/người`], ["Chi phí ước tính 30 ngày", `$${usd30.toFixed(2)}`, `${paidCalls} lượt đã ghi · ${roastCalls} lượt Bố Đời`], ["Chi phí TB mỗi lượt", paidCalls ? `$${(usd30 / paidCalls).toFixed(4)}` : "—", "theo token thực tế"]] as const).map(([l, v, sub]) => (
            <div key={l} className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-muted">{l}</p><p className="text-xl font-black">{v}</p><p className="text-xs text-muted">{sub}</p></div>
          ))}
        </div>
        <div className="mt-3"><Bars data={d.map((x) => ({ ...x, attempts: tutorDays.get(x.day) ?? 0 }))} pick={(x) => x.attempts} color="bg-red-500" /></div>
        {topToday.length > 0 && <p className="mt-2 text-xs text-muted">Hỏi nhiều nhất hôm nay: {topToday.map((r) => `${nameOf.get(r.user_id) ?? "Học viên"} (${r.count})`).join(" · ")}</p>}
      </section>
      <section className="card"><h2 className="mb-1 font-bold">Nguồn đăng ký <span className="text-sm font-normal text-muted">30 ngày, nguồn truy cập đầu tiên của người đăng ký</span></h2>
        <p className="mb-3 text-sm text-muted">Ghi nhận từ khi bật theo dõi; tài khoản cũ hiện là “Không rõ”. Thêm <code>?utm_source=…&amp;utm_medium=…</code> vào liên kết quảng cáo hoặc bài đăng để phân biệt kênh.</p>
        <div className="grid gap-6 md:grid-cols-2">
          {([["Theo nguồn", bySource], ["Theo trang đích đầu tiên (bài blog nào mang khách về)", byLanding]] as const).map(([title, rows]) => (
            <div key={title} className="overflow-x-auto"><p className="mb-1 text-sm font-semibold text-navy">{title}</p>
              <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-2 font-semibold">Nguồn</th><th className="px-2 font-semibold">Đăng ký</th><th className="px-2 font-semibold">Đã thi</th><th className="px-2 font-semibold">Đã mua</th></tr></thead>
                <tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-slate-100"><td className="max-w-[14rem] break-words py-1.5 pr-2">{k}</td><td className="px-2 font-bold">{v.n}</td><td className="px-2">{v.took}</td><td className="px-2">{v.paid}</td></tr>)}</tbody></table>
              {!rows.length && <p className="py-2 text-sm text-muted">Chưa có đăng ký trong 30 ngày.</p>}</div>
          ))}
        </div></section>
      <section className="card"><h2 className="mb-3 font-bold">Phễu chuyển đổi & giữ chân</h2>
        <div className="space-y-2">{steps.map(([l, v], i) => <div key={l}><div className="flex justify-between text-sm"><span>{l}</span><span><b>{v}</b>{i > 0 && funnel.signups > 0 && <span className="ml-2 text-muted">{Math.round((v / funnel.signups) * 100)}% người đăng ký</span>}</span></div><div className="mt-1 h-3 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand" style={{ width: `${funnel.signups ? (v / funnel.signups) * 100 : 0}%` }} /></div></div>)}</div></section>
      <section className="card"><h2 className="mb-1 font-bold">Chất lượng câu hỏi</h2><p className="mb-3 text-sm text-muted">Chỉ tính câu đã có ≥ 3 lượt làm. Câu bị gắn cờ nên được giáo viên rà soát độ khó/đáp án.</p>
        {flagged.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-muted"><th className="py-2">Câu hỏi</th><th>Môn · Chủ đề</th><th>Độ khó gắn</th><th>Lượt</th><th>% đúng</th></tr></thead><tbody>{flagged.map((q) => <tr key={q.id} className="border-t border-slate-100"><td className="py-2"><a href={`/admin/questions/${q.id}`} className="font-semibold text-brand-text hover:underline">Mở câu</a></td><td>{SUBJECTS[q.subject as Subject]} · {q.topic}</td><td>{DIFFICULTY[q.difficulty as keyof typeof DIFFICULTY]}</td><td>{q.shown}</td><td className="font-bold">{q.acc}%</td></tr>)}</tbody></table></div> : <p className="text-sm text-muted">Chưa có câu nào cần rà soát.</p>}</section>
      <section className="card"><h2 className="mb-3 font-bold">Độ chính xác theo chủ đề</h2>
        {(() => { const m = new Map<string, { s: string; shown: number; correct: number }>(); for (const q of (qs ?? []) as QStat[]) { const k = `${q.subject}|${q.topic}`; const e = m.get(k) ?? { s: q.subject, shown: 0, correct: 0 }; e.shown += q.shown; e.correct += q.correct; m.set(k, e); }
          const rows = [...m.entries()].filter(([, v]) => v.shown > 0).map(([k, v]) => ({ k, ...v, acc: Math.round((v.correct / v.shown) * 100) })).sort((a, b) => a.acc - b.acc);
          return rows.length ? <div className="grid gap-2 sm:grid-cols-2">{rows.map((r) => <div key={r.k} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"><span>{r.k.split("|")[1]} <span className="text-xs text-muted">{SUBJECTS[r.s as Subject]}</span></span><b className={r.acc < 50 ? "text-red-600" : ""}>{r.acc}% <span className="text-xs font-normal text-muted">({r.shown})</span></b></div>)}</div> : <p className="text-sm text-muted">Chưa có dữ liệu bài làm.</p>; })()}</section>
    </div>
  );
}
