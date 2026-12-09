-- 0027: Ôn tập ngắt quãng (FSRS, xem src/lib/srs.ts).
-- Mỗi câu hỏi học viên đã làm là một "thẻ" có hạn ôn riêng; mỗi lượt ôn ghi một dòng nhật ký (dùng để tối ưu tham số sau này).
-- Chỉ máy chủ đọc/ghi (adminDb); bật RLS không có policy để trình duyệt không đọc được trực tiếp.

create table if not exists review_cards (
  user_id uuid not null references profiles(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  stability real not null,           -- độ bền trí nhớ (ngày)
  difficulty real not null,          -- độ khó 1–10
  reps int not null default 0,       -- số lượt ôn
  lapses int not null default 0,     -- số lần quên (sai sau khi đã từng ôn)
  last_rating smallint,              -- 1 Quên · 2 Khó · 3 Được · 4 Dễ
  last_review timestamptz,
  due timestamptz not null,          -- hạn ôn kế tiếp
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists review_cards_due on review_cards (user_id, due);
alter table review_cards enable row level security;

create table if not exists review_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  attempt_id uuid references attempts(id) on delete set null,
  rating smallint not null,
  elapsed_days real,                 -- số ngày kể từ lượt ôn trước (null = lần đầu)
  stability real not null,
  difficulty real not null,
  reviewed_at timestamptz not null default now()
);
create index if not exists review_logs_user on review_logs (user_id, reviewed_at desc);
alter table review_logs enable row level security;
