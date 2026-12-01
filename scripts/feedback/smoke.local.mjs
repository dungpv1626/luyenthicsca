// Chạy thử cục bộ (không DB, không gọi AI): giả một bản sửa khuôn, chạy kiểm tra và so câu trước/sau. File khuôn được trả lại như cũ.
import { writeFileSync } from "node:fs";
import { seedFor } from "../../src/lib/templates/index.ts";
import { checkBlock, planRegen, replaceBlock, packVariant } from "../../src/lib/template-patch.ts";
import { checks, dump, locate, run } from "./lib.mjs";

const key = "math.calc.deriv_cubic";
const loc = locate(key);
const seeds = Array.from({ length: 40 }, (_, i) => seedFor(key, i));
const before = dump(key, seeds);
const fake = loc.block.replace("Giá trị của ${M(`f'(${x0})`)} bằng", "Hãy tính ${M(`f'(${x0})`)}.");
console.log("checkBlock:", checkBlock(fake, key, "math"));
try {
  writeFileSync(loc.file, replaceBlock(loc.src, key, fake));
  let t = Date.now(); const c = checks(); console.log("checks ok:", c.ok, `${((Date.now() - t) / 1000).toFixed(1)}s`, c.out.slice(-300));
  const after = dump(key, seeds);
  const s = seeds.find((x) => before.get(x) && after.get(x));
  console.log("trước:", before.get(s).vi.body, "\nsau:  ", after.get(s).vi.body);
  const rows = seeds.slice(0, 5).filter((x) => before.get(x)).map((x, i) => ({ id: "q" + i, status: "approved", review_note: null, params: { seed: x }, ...packVariant(before.get(x), x) }));
  const p = planRegen(rows, before, after);
  console.log("plan:", p.update.length, "cập nhật,", p.remove.length, "gỡ,", p.manual.length, "giữ; đáp án giữ nguyên:", p.update.every((u, i) => u.fields.correct_answer === rows[i].correct_answer));
  console.log(run("git", ["diff", "--stat", "--", loc.file]).stdout);
  // mã sai kiểu → checks phải báo lỗi
  writeFileSync(loc.file, replaceBlock(loc.src, key, fake.replace("const ans = ", "const ans: string = ")));
  t = Date.now(); const bad = checks(); console.log("mã sai kiểu bị chặn:", !bad.ok, `${((Date.now() - t) / 1000).toFixed(1)}s`);
} finally {
  writeFileSync(loc.file, loc.src);
}
console.log("đã trả file:", run("git", ["diff", "--stat", "--", loc.file]).stdout.trim() === "");
