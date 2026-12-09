-- 0028: Thẻ ghi nhớ (flashcard) kiểu Anki, xem src/lib/flashcards.ts.
-- flashcards: nội dung thẻ (AI soạn nháp hoặc nhân viên nhập); chỉ status = 'approved' hiện cho học viên.
-- flashcard_state: lịch ôn FSRS của từng học viên với từng thẻ (giống review_cards của 0027).
-- flashcard_logs: mỗi lần học viên tự chấm một thẻ.
-- Chỉ máy chủ đọc/ghi (adminDb); bật RLS không có policy.

create table if not exists flashcards (
  id uuid primary key default gen_random_uuid(),
  deck text not null,                          -- khóa bộ thẻ (DECKS trong flashcards.ts)
  subject text not null,
  front text not null,                         -- mặt trước (Markdown + LaTeX $...$)
  back text not null,                          -- mặt sau
  note text,                                   -- ví dụ / mẹo nhớ (tùy chọn)
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected')),
  origin text not null default 'manual' check (origin in ('ai', 'manual')),
  batch_id text,                               -- lô AI soạn
  position int not null default 0,             -- thứ tự học thẻ mới trong bộ
  created_by uuid references profiles(id) on delete set null,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists flashcards_deck on flashcards (deck, status, position);
alter table flashcards enable row level security;

create table if not exists flashcard_state (
  user_id uuid not null references profiles(id) on delete cascade,
  card_id uuid not null references flashcards(id) on delete cascade,
  stability real not null,
  difficulty real not null,
  reps int not null default 0,
  lapses int not null default 0,
  last_rating smallint,
  last_review timestamptz,
  due timestamptz not null,
  created_at timestamptz not null default now(),   -- lần đầu học thẻ này (đếm thẻ mới mỗi ngày)
  primary key (user_id, card_id)
);
create index if not exists flashcard_state_due on flashcard_state (user_id, due);
alter table flashcard_state enable row level security;

create table if not exists flashcard_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  card_id uuid not null references flashcards(id) on delete cascade,
  rating smallint not null,
  elapsed_days real,
  stability real not null,
  difficulty real not null,
  reviewed_at timestamptz not null default now()
);
create index if not exists flashcard_logs_user on flashcard_logs (user_id, reviewed_at desc);
alter table flashcard_logs enable row level security;
