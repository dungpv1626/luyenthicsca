-- Góp ý sửa khuôn, phần 3: hoàn tác bản sửa đã áp dụng.
-- reverting = quản trị đã bấm Hoàn tác, đang chạy nền; reverted = khuôn và biến thể đã về như trước.
alter table template_feedback drop constraint if exists template_feedback_status_check;
alter table template_feedback add constraint template_feedback_status_check
  check (status in ('pending','drafting','proposed','needs_human','approved','applied','cancelled','reverting','reverted'));
