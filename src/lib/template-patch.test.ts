import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMPLATES, mkRng, seedFor, validateVariant } from "./templates/index.ts";
import { answerPerm, checkBlock, codeOnly, findBlock, packVariant, planRegen, replaceBlock, sameContent, type QRow } from "./template-patch.ts";

const FILES = ["math", "physics", "chemistry", "extra", "gaps"].map((f) => readFileSync(new URL(`./templates/${f}.ts`, import.meta.url), "utf8"));
const blockOf = (key: string) => { for (const src of FILES) { const b = findBlock(src, key); if (b) return b; } return null; };

test("tìm được đúng một khối cho mọi khuôn; thay khối bằng chính nó thì file không đổi", () => {
  for (const t of TEMPLATES) {
    const hits = FILES.filter((src) => findBlock(src, t.key));
    assert.equal(hits.length, 1, `${t.key}: tìm thấy ở ${hits.length} file`);
    const b = findBlock(hits[0], t.key)!;
    assert.ok(b.text.startsWith(`add({ key: "${t.key}",`) && b.text.endsWith("} });"), t.key);
    assert.equal(replaceBlock(hits[0], t.key, b.text), hits[0]);
  }
  assert.equal(findBlock(FILES[0], "khong.co.khuon"), null);
});

test("mọi khuôn hiện có đều qua bộ kiểm tra an toàn (không chặn oan)", () => {
  for (const t of TEMPLATES) assert.equal(checkBlock(blockOf(t.key)!.text, t.key, t.subject), null, t.key);
});

test("chặn mã nguy hiểm hoặc sai phạm vi", () => {
  const t = TEMPLATES[0], ok = blockOf(t.key)!.text;
  const inject = (code: string) => ok.replace("build(r) {", `build(r) { ${code};`);
  for (const bad of [
    "process.env.SUPABASE_SERVICE_ROLE_KEY", "require('fs')", "globalThis.x = 1", "fetch('https://x.y')", "eval('1')",
    "new Function('return 1')()", "(() => 0).constructor('x')", "const o = {}; o['constr' + 'uctor']", "await 1", "setTimeout(() => 0, 1)",
  ]) assert.notEqual(checkBlock(inject(bad), t.key, t.subject), null, bad);
  assert.notEqual(checkBlock(ok.replace(t.key, "khac.key"), t.key, t.subject), null, "sai khóa");
  assert.notEqual(checkBlock(ok, t.key, t.subject === "math" ? "physics" : "math"), null, "sai môn");
  assert.notEqual(checkBlock(ok + "\nadd({ key: \"x\" } });", t.key, t.subject), null, "hai khối");
  assert.notEqual(checkBlock(ok.slice(0, -5), t.key, t.subject), null, "thiếu đóng khối");
  // chữ trong đề không bị coi là mã
  assert.equal(checkBlock(inject("const s = `The process of import ${1 + 2} with Function`"), t.key, t.subject), null);
});

test("codeOnly: bỏ nội dung chuỗi, giữ biểu thức trong ${…}, chịu được regex và chú thích", () => {
  assert.equal(codeOnly('a("process") + b'), 'a("") + b');
  assert.ok(codeOnly("`x ${process.env} y`").includes("process.env"));
  assert.ok(!codeOnly("`x ${ `inner ${1}` } fetch`").includes("fetch"));
  assert.ok(!codeOnly("s.replace(/\"/g, '') // process").includes("process"));
  assert.ok(codeOnly("const r = a / b; process").includes("process"));
});

test("packVariant khớp cách sinh câu ban đầu: đáp án đúng chỉ phụ thuộc hạt giống", () => {
  const t = TEMPLATES[0];
  const seed = seedFor(t.key, 0), v = t.build(mkRng(seed))!;
  const f = packVariant(v, seed), perm = answerPerm(seed);
  assert.deepEqual([...perm].sort(), [0, 1, 2, 3]);
  assert.equal(f.options[f.correct_answer], v.vi.opts[0]);
  assert.equal(f.translations.en.options[f.correct_answer], v.en.opts[0]);
  assert.equal(f.explanation, v.vi.steps);
  assert.ok(sameContent(JSON.parse(JSON.stringify(f)), f));
  assert.ok(!sameContent({ ...f, body: f.body + " " }, f));
});

test("planRegen: cập nhật câu nguyên bản, gỡ câu không còn hợp lệ, giữ câu sửa tay và câu gỡ lẻ", () => {
  const t = TEMPLATES.find((x) => x.subject === "math")!;
  const seeds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => seedFor(t.key, i)).filter((s) => { const v = t.build(mkRng(s)); return v && !validateVariant(v); }).slice(0, 5);
  assert.equal(seeds.length, 5);
  const before = new Map(seeds.map((s) => [s, t.build(mkRng(s))]));
  const after = new Map(seeds.map((s, i) => { const v = t.build(mkRng(s))!; return [s, i === 1 ? null : { ...v, vi: { ...v.vi, body: v.vi.body + " (sửa)" } }]; }));
  const row = (i: number, extra: Partial<QRow> = {}): QRow => ({ id: `q${i}`, status: "approved", review_note: null, params: { seed: seeds[i] }, ...packVariant(before.get(seeds[i])!, seeds[i]), ...extra });
  const rows = [row(0), row(1), row(2, { body: "giáo viên đã sửa" }), row(3, { status: "rejected", review_note: "Gỡ biến thể: số xấu" }), row(4, { status: "rejected", review_note: "Loại khuôn: sai đề" }), { ...row(0), id: "x", params: null }];
  const p = planRegen(rows, before, after);
  assert.deepEqual(p.update.map((u) => u.id), ["q0", "q4"]);
  assert.ok(p.update[0].fields.body.endsWith(" (sửa)"));
  assert.equal(p.update[0].fields.correct_answer, rows[0].correct_answer);
  assert.equal(p.update[1].prev_status, "rejected");
  assert.deepEqual(p.remove.map((u) => u.id), ["q1"]);
  assert.deepEqual(p.manual, ["q2", "x"]);
  assert.equal(p.skipped, 1);
});
