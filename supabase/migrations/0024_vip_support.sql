-- Hỗ trợ VIP (BRD v1.1 mục 12): yêu cầu hỗ trợ của học viên VIP, trao đổi với nhân viên, và các buổi tư vấn đã dùng.
-- Định mức buổi tư vấn tính trong code (src/lib/vip.ts) từ các đơn VIP còn hạn; bảng vip_sessions chỉ ghi các buổi đã dùng.
create table if not exists vip_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type text not null check (type in ('SUP01','SUP02','SUP03','SUP04','SUP05','SUP06')),
  title text not null check (length(title) between 3 and 200),
  status text not null default 'new' check (status in ('new','assigned','in_progress','waiting_student','resolved','closed')),
  assignee uuid references profiles(id),
  preferred_time text,                     -- khung giờ mong muốn cho buổi tư vấn (nhân viên xác nhận thủ công)
  rating int check (rating between 1 and 5),
  rating_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vip_tickets_user_idx on vip_tickets (user_id, created_at desc);
create index if not exists vip_tickets_status_idx on vip_tickets (status, updated_at desc);
alter table vip_tickets enable row level security;     -- chỉ service role

create table if not exists vip_messages (
  id bigserial primary key,
  ticket_id uuid not null references vip_tickets(id) on delete cascade,
  author uuid not null references profiles(id),
  staff boolean not null default false,
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists vip_messages_ticket_idx on vip_messages (ticket_id, created_at);
alter table vip_messages enable row level security;

create table if not exists vip_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  ticket_id uuid references vip_tickets(id) on delete set null,
  kind text not null check (kind in ('lo_trinh','dinh_huong','ra_soat')),
  used_at timestamptz not null default now(),
  staff uuid not null references profiles(id),
  note text
);
create index if not exists vip_sessions_user_idx on vip_sessions (user_id, used_at);
alter table vip_sessions enable row level security;
