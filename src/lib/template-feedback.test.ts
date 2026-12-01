import { test } from "node:test";
import assert from "node:assert/strict";
import { historyEntry, isOpen, nextStatus, parseProposal } from "./template-feedback.ts";

test("vòng đời: gửi → AI sửa → giáo viên xem → chưa ổn → sửa lại → áp dụng", () => {
  let s = "pending" as const as Parameters<typeof nextStatus>[0];
  s = nextStatus(s, "start_draft")!; assert.equal(s, "drafting");
  s = nextStatus(s, "propose")!; assert.equal(s, "proposed");
  s = nextStatus(s, "revise")!; assert.equal(s, "pending", "Chưa ổn: quay lại cho AI sửa tiếp");
  s = nextStatus(nextStatus(s, "start_draft")!, "propose")!;
  s = nextStatus(s, "approve")!; assert.equal(s, "approved");
  s = nextStatus(s, "applied")!; assert.equal(s, "applied");
  assert.equal(isOpen(s), false);
});

test("không cho chuyển trạng thái sai", () => {
  assert.equal(nextStatus("pending", "approve"), null, "chưa có đề xuất thì không áp dụng được");
  assert.equal(nextStatus("drafting", "approve"), null);
  assert.equal(nextStatus("applied", "revise"), null);
  assert.equal(nextStatus("approved", "cancel"), null, "đã đồng ý thì không hủy ngang");
  assert.equal(nextStatus("drafting", "add_note"), null, "AI đang sửa thì không chen góp ý");
  assert.equal(nextStatus("drafting", "give_up"), "needs_human");
  assert.equal(nextStatus("needs_human", "add_note"), "pending");
});

test("kiểm tra đề xuất của AI", () => {
  const lang = { body: "Đề", opts: ["$1$", "$2$", "$3$", "$4$"], steps: "Giải" };
  assert.ok(parseProposal({ summary: "Đổi đáp án nhiễu", samples: [{ vi: lang, en: lang, zh: lang }] }));
  assert.equal(parseProposal({ summary: "", samples: [{ vi: lang }] }), null);
  assert.equal(parseProposal({ summary: "x", samples: [] }), null);
  assert.equal(parseProposal({ summary: "x", samples: [{ vi: { ...lang, opts: ["1", "2", "3"] } }] }), null, "phải đủ 4 phương án");
  assert.equal(parseProposal({ summary: "x", samples: [{ en: lang }] }), null, "bắt buộc có tiếng Việt");
  assert.equal(parseProposal(null), null);
});

test("nhật ký cắt nội dung quá dài", () => {
  assert.equal(historyEntry("feedback", "u1", "a".repeat(5000)).text.length, 2000);
});

test("hoàn tác: chỉ từ Đã áp dụng; lỗi hoàn tác thì giữ Đã áp dụng; áp dụng lỗi thì cần người", () => {
  assert.equal(nextStatus("applied", "undo"), "reverting");
  assert.equal(nextStatus("reverting", "reverted"), "reverted");
  assert.equal(nextStatus("reverting", "undo_failed"), "applied");
  assert.equal(nextStatus("approved", "undo"), null);
  assert.equal(nextStatus("reverted", "undo"), null);
  assert.equal(nextStatus("approved", "give_up"), "needs_human");
  assert.equal(isOpen("reverting"), true);
  assert.equal(isOpen("reverted"), false);
});

test("đề xuất: câu trước/sau phải khớp số lượng, số liệu ảnh hưởng là số không âm", () => {
  const lang = { body: "Đề", opts: ["1", "2", "3", "4"], steps: "Giải" };
  const p = parseProposal({ summary: "x", samples: [{ vi: lang }], before: [{ vi: lang }], impact: { update: 12.7, remove: -3, manual: "x" } })!;
  assert.equal(p.before?.length, 1);
  assert.deepEqual(p.impact, { update: 12, remove: 0, manual: 0 });
  assert.equal(parseProposal({ summary: "x", samples: [{ vi: lang }], before: [{ vi: lang }, { vi: lang }] })!.before, undefined);
});
