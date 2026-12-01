#!/usr/bin/env node
// Phần 3 "Góp ý sửa khuôn": áp dụng các bản sửa giáo viên đã đồng ý (approved) và hoàn tác các bản quản trị yêu cầu (reverting).
// Mỗi lần chạy xử lý TẤT CẢ góp ý đang chờ (chạy chồng nhau thì lần sau làm nốt), rồi triển khai website một lần.
// Áp dụng = thay đúng khối khuôn trong mã → kiểm tra tự động → commit + push → sinh lại biến thể trong DB (cùng hạt giống nên
// đáp án đúng giữ nguyên chữ cái; câu đã sửa tay giữ nguyên) → khuôn về "Giáo viên đã duyệt" → npm run cf:deploy.
//   node scripts/feedback/apply.mjs   (env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GH_PUSH_TOKEN, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID)
import { writeFileSync } from "node:fs";
import { TEMPLATES } from "../../src/lib/templates/index.ts";
import { REMOVED_NOTE, checkBlock, packVariant, planRegen, replaceBlock, sameContent } from "../../src/lib/template-patch.ts";
import { RUN_URL, addNote, checks, db, dump, locate, move, run, variantsOf } from "./lib.mjs";

const sb = db();
const DRY = process.argv.includes("--dry");
const BRANCH = process.env.GITHUB_REF_NAME;
const { data: queue, error } = await sb.from("template_feedback").select("*").in("status", ["approved", "reverting"]).order("updated_at");
if (error) throw new Error(error.message);
if (!queue.length) { console.log("Không có góp ý nào chờ áp dụng / hoàn tác."); process.exit(0); }

const git = (...args) => { const r = run("git", args); if (!r.ok) throw new Error(`git ${args[0]}: ${r.out.slice(-800)}`); return r.stdout.trim(); };
const BOT = ["-c", "user.name=luyenthicsca-bot", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"];
function commitAndPush(file, message) {
  git("add", "--", file);
  git(...BOT, "commit", "-m", message);
  const sha = git("rev-parse", "HEAD");
  if (DRY) return sha;
  const token = process.env.GH_PUSH_TOKEN, repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo || !BRANCH) throw new Error("Thiếu GH_PUSH_TOKEN / GITHUB_REPOSITORY / GITHUB_REF_NAME để đẩy mã.");
  const remote = `https://x-access-token:${token}@github.com/${repo}.git`;
  for (let i = 0; i < 3; i++) {
    if (run("git", ["push", remote, `HEAD:${BRANCH}`]).ok) return git("rev-parse", "HEAD");
    // Có commit mới trên nhánh (người khác vừa đẩy): kéo về, đặt commit của mình lên trên rồi đẩy lại.
    const p = run("git", [...BOT, "pull", "--rebase", remote, BRANCH]);
    if (!p.ok) { run("git", ["rebase", "--abort"]); break; }
  }
  throw new Error("Không đẩy được mã lên GitHub (xung đột với thay đổi khác).");
}
const resetTo = (sha) => run("git", ["reset", "--hard", sha]);
const summaryLine = (s) => s.split("\n")[0].slice(0, 120);

let changed = 0;
const touched = [];
for (const row of queue) {
  const p = row.proposal ?? {};
  const tpl = TEMPLATES.find((t) => t.key === row.template_key);
  const head = git("rev-parse", "HEAD");
  const undo = row.status === "reverting";
  let pushed = false;
  const fail = async (why) => {
    if (!pushed) resetTo(head);
    else why = `mã đã đẩy lên GitHub nhưng cập nhật dữ liệu bị lỗi (${why}). Cần quản trị kiểm tra.`;
    if (undo) await move(sb, row.id, "undo_failed", {}, "needs_human", `Chưa hoàn tác được: ${why}${RUN_URL ? `\nNhật ký chạy: ${RUN_URL}` : ""}`);
    else await move(sb, row.id, "give_up", {}, "needs_human", `Chưa áp dụng được: ${why}${RUN_URL ? `\nNhật ký chạy: ${RUN_URL}` : ""}`);
    console.log(`${row.template_key}: ${why}`);
  };
  try {
    if (!tpl || !p.block || !p.base_block) { await fail("đề xuất thiếu dữ liệu mã khuôn."); continue; }
    const loc = locate(tpl.key);
    // Áp dụng: mã hiện tại phải còn đúng như lúc AI soạn. Hoàn tác: mã hiện tại phải còn đúng bản đã áp dụng.
    const [from, to] = undo ? [p.block, p.base_block] : [p.base_block, p.block];
    if (!loc || loc.block !== from) { await fail(undo ? "khuôn đã được sửa thêm sau khi áp dụng, cần người hoàn tác bằng tay." : "khuôn đã đổi kể từ lúc AI soạn đề xuất. Hãy gửi lại góp ý để AI soạn trên bản mới."); continue; }
    if (!undo) { const bad = checkBlock(to, tpl.key, tpl.subject); if (bad) { await fail(bad); continue; } }

    const rows = await variantsOf(sb, tpl.key);
    const seeds = rows.map((r) => r.params?.seed).filter((s) => typeof s === "number");
    const before = dump(tpl.key, seeds);
    writeFileSync(loc.file, replaceBlock(loc.src, tpl.key, to));
    const c = checks();
    if (!c.ok) { await fail(`mã sau khi ${undo ? "hoàn tác" : "sửa"} không qua kiểm tra tự động:\n${c.out.slice(-1200)}`); continue; }
    const after = dump(tpl.key, seeds);
    const sha = commitAndPush(loc.file, `${undo ? "Hoàn tác" : "Áp dụng"} góp ý sửa khuôn ${tpl.key}: ${summaryLine(p.summary ?? "")}\n\nGóp ý ${row.id}${RUN_URL ? `\n${RUN_URL}` : ""}`);
    pushed = true;
    const now = new Date().toISOString();
    const upd = (id, patch) => (DRY ? Promise.resolve() : sb.from("questions").update(patch).eq("id", id).then(({ error: e }) => { if (e) throw new Error(e.message); }));

    if (!undo) {
      const plan = planRegen(rows, before, after);
      for (const u of plan.update) await upd(u.id, { ...u.fields, ...(u.prev_status === "rejected" ? { status: "approved", review_note: "Khuôn đã sửa theo góp ý" } : {}), reviewed_at: now });
      for (const r of plan.remove) await upd(r.id, { status: "rejected", auto_published: false, review_note: REMOVED_NOTE, reviewed_at: now });
      const { data: prev } = await sb.from("template_reviews").select("status, note, reviewer, reviewed_at").eq("template_key", tpl.key).maybeSingle();
      if (!DRY) await sb.from("template_reviews").upsert({ template_key: tpl.key, status: "approved", reviewer: row.decided_by, note: "Đã sửa theo góp ý", reviewed_at: now });
      const applied = { commit: sha, at: now, updated: plan.update.map(({ id, prev_status, prev_note }) => ({ id, prev_status, prev_note })), removed: plan.remove, prev_review: prev ?? null, deployed: false };
      await move(sb, row.id, "applied", { proposal: { ...p, applied } }, "applied",
        `Đã cập nhật ${plan.update.length} biến thể theo khuôn mới${plan.remove.length ? `, gỡ ${plan.remove.length} biến thể không còn hợp lệ` : ""}${plan.manual.length ? `, giữ nguyên ${plan.manual.length} câu đã sửa tay` : ""}. Mã: ${sha.slice(0, 7)}.`);
    } else {
      const a = p.applied ?? { updated: [], removed: [] };
      const byId = new Map(rows.map((r) => [r.id, r]));
      let back = 0, kept = 0;
      for (const u of a.updated) {
        const r = byId.get(u.id), s = r?.params?.seed, now_ = typeof s === "number" && before.get(s), base = typeof s === "number" && after.get(s);
        if (r && now_ && base && sameContent(r, packVariant(now_, s))) { await upd(u.id, { ...packVariant(base, s), status: u.prev_status, review_note: u.prev_note }); back++; } else kept++;
      }
      for (const u of a.removed) {
        const r = byId.get(u.id);
        if (r && r.status === "rejected" && r.review_note === REMOVED_NOTE) { await upd(u.id, { status: u.prev_status, review_note: u.prev_note }); back++; } else kept++;
      }
      if (!DRY) {
        if (a.prev_review) await sb.from("template_reviews").upsert({ template_key: tpl.key, ...a.prev_review });
        else await sb.from("template_reviews").update({ status: "pending", reviewer: null, note: null, reviewed_at: null }).eq("template_key", tpl.key);
      }
      await move(sb, row.id, "reverted", {}, "reverted", `Đã hoàn tác: ${back} câu về như trước${kept ? `, ${kept} câu đã được sửa tay sau khi áp dụng nên giữ nguyên` : ""}. Mã: ${sha.slice(0, 7)}.`);
    }
    changed++; touched.push(row.id);
  } catch (e) {
    console.error(e);
    await fail(String(e?.message ?? e).slice(0, 800));
  }
}

// Đưa mã mới lên website (khung xem khuôn trong trang quản trị dùng mã khuôn; câu cho học viên đã cập nhật trong DB ở trên).
if (changed && !DRY) {
  const env = { ...process.env };
  for (const k of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL", "GH_PUSH_TOKEN", "ANTHROPIC_API_KEY"]) delete env[k];
  const d = run("npm", ["run", "cf:deploy"], { env, timeout: 1_200_000 });
  console.log(d.out.slice(-3000));
  for (const id of touched) await addNote(sb, id, d.ok ? "deployed" : "deploy_failed", d.ok ? "Đã đưa lên website." : `Chưa đưa được lên website (câu hỏi cho học viên đã cập nhật). Quản trị cần chạy lại triển khai.${RUN_URL ? `\nNhật ký chạy: ${RUN_URL}` : ""}`);
  if (!d.ok) process.exit(1);
}
