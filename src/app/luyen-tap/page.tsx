import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { SubmitButton } from "@/components/SubmitButton";
import { practiceUsedToday, wrongQuestionIds } from "@/lib/exam";
import { dueCount } from "@/lib/srs-data";
import { getAccess } from "@/lib/entitlement";
import { FREE_PRACTICE_PER_DAY } from "@/lib/practice-limit";
import { PLAN_SUBJECTS, planDef } from "@/lib/plans";
import { getSkillProfile } from "@/lib/skills";
import { PracticeFilters } from "@/components/PracticeFilters";
import { MODULES } from "@/lib/syllabus";
import { topicStats } from "@/lib/topic-stats";
import { TopicExplorer } from "@/components/TopicExplorer";
import type { Subject as SylSubject } from "@/lib/syllabus";
import { DIFFICULTY, SUBJECTS } from "@/lib/constants";
import { PageHeader } from "@/components/Section";
import { Icon } from "@/components/Icon";
import { startPracticeAction } from "../exam-actions";

export const metadata = { title: "Luyện tập theo chủ đề" };

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; subject?: string; module?: string; track?: string }> }) {
  const me = await requireMe("/luyen-tap");
  const { error, subject: qSubject = "", module: qModule = "", track: qTrack = "" } = await searchParams;
  const [wrong, sk, stats, access, due] = await Promise.all([wrongQuestionIds(me.id), getSkillProfile(me.id), topicStats(), getAccess(me.id), dueCount(me.id)]);
  // môn luyện không giới hạn: Premium/VIP mọi môn, Basic các môn đã chọn; còn lại 20 câu Dễ/ngày
  const unlocked: string[] = access.fullUntil ? [...PLAN_SUBJECTS] : PLAN_SUBJECTS.filter((s) => access.subjects[s]);
  const limited = unlocked.length < PLAN_SUBJECTS.length;
  const left = limited ? Math.max(0, FREE_PRACTICE_PER_DAY - (await practiceUsedToday(me.id, access))) : null;
  const tsub = (["math", "physics", "chemistry", "chinese"].includes(qSubject) ? qSubject : "math") as SylSubject;
  const bySubject = stats.rawTopics;
  return (
    <div>
      <PageHeader en="Practice" vi="Ngân hàng câu hỏi">Học theo chuyên đề của đề cương CSCA, hoặc tự chọn môn, độ khó và số câu. Mỗi câu có giải thích; câu sai được lưu để luyện lại.</PageHeader>
      {limited ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft p-4 text-sm text-slate-700">
          <p>
            <b>{unlocked.length ? `Môn ngoài gói ${planDef(access.plan).name}` : `Gói ${planDef(access.plan).name}`}: {FREE_PRACTICE_PER_DAY} câu Dễ mỗi ngày.</b>{" "}
            Hôm nay còn <b className={left ? "text-brand-text" : "text-danger"}>{left}/{FREE_PRACTICE_PER_DAY} câu</b>. Luyện lại câu đã sai không tính vào hạn mức.
            {unlocked.length > 0 && <> Các môn trong gói luyện không giới hạn.</>}
          </p>
          <Link href="/bang-gia" className="btn !py-2 text-sm">Nâng cấp để luyện không giới hạn</Link>
        </div>
      ) : (
        <p className="rounded-2xl bg-brand-soft p-4 text-sm text-slate-700"><b>Gói {planDef(access.plan).name}: luyện tập không giới hạn</b>, mọi độ khó, cả 4 môn.</p>
      )}
      {error && <p role="alert" className="my-4 rounded-xl bg-warning-bg p-3 text-sm text-warning">{
        error === "quota" ? <>Bạn đã dùng hết {FREE_PRACTICE_PER_DAY} câu luyện tập hôm nay. Quay lại vào ngày mai, luyện lại câu đã sai, hoặc <Link href="/bang-gia" className="font-semibold underline">nâng cấp gói</Link> để luyện không giới hạn.</>
        : error === "hard" ? <>Câu Trung bình và Khó dành cho gói trả phí của môn này. Hãy chọn Dễ, hoặc <Link href="/bang-gia" className="font-semibold underline">xem các gói</Link>.</>
        : "Chưa có câu hỏi phù hợp với lựa chọn này. Hãy thử bộ lọc khác."}</p>}
      <section aria-labelledby="loc-tu-do" className="my-6">
      <h2 id="loc-tu-do" className="mb-3 text-lg font-extrabold text-navy">Chọn bộ lọc tự do</h2>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <form action={startPracticeAction} className="card space-y-4">
          <PracticeFilters bySubject={bySubject} subjects={SUBJECTS} difficulties={DIFFICULTY} modules={Object.fromEntries(Object.entries(MODULES).map(([k, v]) => [k, v.map((m) => ({ key: m.key, name: m.name }))]))} defaultSubject={qSubject} defaultModule={qModule} unlocked={unlocked} />
          <SubmitButton className="btn w-full" pendingText="Đang chọn câu hỏi…">Bắt đầu luyện tập</SubmitButton>
        </form>
        <form action={startPracticeAction} className="card flex flex-col justify-between gap-4 bg-gradient-to-br from-brand-soft to-surface">
          <input type="hidden" name="mode" value="wrong" /><input type="hidden" name="count" value="20" />
          <div><span className="grid h-12 w-12 place-items-center rounded-full bg-brand text-white"><Icon name="pencil" /></span><h2 className="mt-3 text-lg font-bold">Câu đã sai</h2><p className="mt-1 text-sm text-slate-600">{wrong.length ? `Bạn có ${wrong.length} câu từng làm sai. Làm lại để biến chỗ hổng thành điểm mạnh.` : "Chưa có câu sai nào. Hãy làm một bài thi để bắt đầu."}</p></div>
          <SubmitButton disabled={!wrong.length} className="btn w-full" pendingText="Đang chọn câu hỏi…">Luyện lại tối đa 20 câu</SubmitButton>
          <Link href="/on-tap" className="-mt-1 text-center text-sm font-semibold text-brand-text hover:underline">{due ? `🔁 ${due} câu đến hạn ôn tập ngắt quãng →` : "🔁 Lịch ôn tập ngắt quãng →"}</Link>
        </form>
      </div>
      </section>
      {sk.weak.length > 0 && (
        <section className="card mb-6 !p-4" aria-label="Chủ đề nên ôn">
          <p className="text-sm font-extrabold text-navy">Chủ đề nên ôn <span className="font-normal text-muted">· dựa trên các bài bạn đã làm, bấm để luyện 10 câu</span></p>
          <div className="mt-2 flex flex-wrap gap-2">{sk.weak.map((t) => (
            <form key={t.subject + t.topic} action={startPracticeAction}><input type="hidden" name="subject" value={t.subject} /><input type="hidden" name="topic" value={t.topic} /><input type="hidden" name="count" value="10" />
              <button className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-full border border-red-200 bg-danger-bg px-4 text-sm font-semibold text-red-800 transition hover:-translate-y-0.5 hover:border-red-400">{t.topic}<span className="text-xs font-bold text-red-600">{t.pct}%</span></button></form>))}
          </div>
        </section>
      )}
      <TopicExplorer subject={tsub} stats={stats} track={qTrack === "humanities" ? "humanities" : "science"} />
    </div>
  );
}
