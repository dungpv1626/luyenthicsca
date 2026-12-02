import { test } from "node:test";
import assert from "node:assert/strict";
import { callName, isTutorMode, needsCare, profileBlock, systemPrompt } from "./tutor-persona.ts";

test("callName: lấy tên gọi là chữ cuối của họ tên", () => {
  assert.equal(callName("Nguyễn Văn An"), "An");
  assert.equal(callName("  Trần  Thị Minh Thư "), "Thư");
  assert.equal(callName(""), "");
  assert.equal(callName("Dũng Phạm"), "Dũng", "tên trước họ sau");
  assert.equal(callName("Phạm Văn Dũng"), "Dũng");
});

test("profileBlock: có tên, số ngày tới kỳ thi, chủ đề yếu và việc hôm nay trong lộ trình", () => {
  const s = profileBlock({
    fullName: "Lê Hoàng Nam", target: "Đại học Chiết Giang", examDate: "2027-03-10", today: "2027-03-01", planName: "Premium", readiness: 62,
    weak: [{ topic: "Hàm số", pct: 40 }], strong: [{ topic: "Dao động", pct: 85 }],
    plan: { goal: "Toán ≥ 80", targetReadiness: 80, todayTasks: ["Luyện Hàm số 10 câu"], overdue: 2, doneTasks: 5, totalTasks: 20 },
  });
  assert.match(s, /Tên gọi: Nam/);
  assert.match(s, /còn 9 ngày/);
  assert.match(s, /Hàm số 40%/);
  assert.match(s, /trễ 2 nhiệm vụ/);
  assert.match(s, /Luyện Hàm số 10 câu/);
});

test("profileBlock: thiếu dữ liệu thì không bịa, gợi ý tạo lộ trình / làm Quick Test", () => {
  const s = profileBlock({ fullName: "", today: "2027-01-01", plan: null });
  assert.match(s, /đừng bịa tên/);
  assert.match(s, /Chưa tạo lộ trình/);
  assert.match(s, /Quick Test/);
  assert.doesNotMatch(s, /Ngày thi/);
});

test("systemPrompt: chế độ Bố Đời xưng tao – mày, có quy tắc cấm và hồ sơ; care thì chuyển nghiêm túc", () => {
  const roast = systemPrompt("roast", "- Tên gọi: An");
  assert.match(roast, /Xưng "tao", gọi học sinh là "mày"/);
  assert.match(roast, /TUYỆT ĐỐI KHÔNG/);
  assert.match(roast, /Tên gọi: An/);
  const care = systemPrompt("roast", "- Tên gọi: An", true);
  assert.doesNotMatch(care, /Xưng "tao"/);
  assert.match(care, /NGHIÊM TÚC/);
  assert.doesNotMatch(systemPrompt("serious", ""), /tao/);
});

test("needsCare và isTutorMode", () => {
  assert.equal(needsCare("Thôi đi, đừng chửi nữa"), true);
  assert.equal(needsCare("Em áp lực quá, muốn bỏ cuộc"), true);
  assert.equal(needsCare("Giải giúp tao câu hàm số này"), false);
  assert.equal(isTutorMode("roast"), true);
  assert.equal(isTutorMode("evil"), false);
});
