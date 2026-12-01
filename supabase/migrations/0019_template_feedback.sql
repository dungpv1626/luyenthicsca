-- Góp ý sửa khuôn câu hỏi: giáo viên góp ý → AI soạn bản sửa (GitHub Actions) → giáo viên xem trước/sau → áp dụng.
-- Vòng đời (status):
--   pending      chờ AI sửa (mới gửi, hoặc giáo viên bấm "Chưa ổn")
--   drafting     AI đang sửa
--   proposed     AI đã đề xuất, chờ giáo viên xem trước/sau
--   needs_human  AI không tự sửa được (test không qua / ngoài phạm vi), cần người xem
--   approved     giáo viên bấm Áp dụng, chờ đưa lên website và tạo lại biến thể
--   applied      đã áp dụng
--   cancelled    người gửi hoặc quản trị hủy
create table if not exists template_feedback (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  subject text not null check (subject in ('math','physics','chemistry','chinese')),
  author uuid not null references profiles(id),
  note text not null check (length(note) between 5 and 2000),
  status text not null default 'pending' check (status in ('pending','drafting','proposed','needs_human','approved','applied','cancelled')),
  revision int not null default 0,
  -- Đề xuất của AI: { summary, samples: [{ vi:{body,opts,steps}, en:{…}, zh:{…} }], branch, run_url, patch }
  proposal jsonb,
  -- Nhật ký: [{ at, by, kind: 'created'|'feedback'|'proposed'|'needs_human'|'approved'|'applied'|'cancelled', text }]
  history jsonb not null default '[]'::jsonb,
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists template_feedback_key_idx on template_feedback (template_key, status);
create index if not exists template_feedback_status_idx on template_feedback (status, updated_at);
alter table template_feedback enable row level security;   -- chỉ service role (server) đọc/ghi
