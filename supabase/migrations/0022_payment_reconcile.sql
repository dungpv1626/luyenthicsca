-- Thanh toán theo BRD v1.1 mục 8.2, 9.2, 9.3, 14.1:
-- * Trạng thái đơn mới: expired (quá hạn thanh toán, mặc định 30 phút) và needs_review (lệch số tiền / cần quản trị kiểm tra).
-- * payment_webhooks: lưu nguyên bản mọi webhook đã xác thực; mã giao dịch SePay là duy nhất → gửi lại nhiều lần không kích hoạt trùng.
-- * orders.payment_ref: mã giao dịch đã dùng để xác nhận đơn, duy nhất → một giao dịch không ghi cho hai đơn.
-- * order_events: lịch sử đổi trạng thái đơn (ai, lúc nào, lý do).
-- Lưu ý: ALTER TYPE … ADD VALUE không dùng được giá trị mới trong cùng giao dịch, nên file này không dùng 'expired' / 'needs_review' ở dưới.
alter type order_status add value if not exists 'expired';
alter type order_status add value if not exists 'needs_review';

alter table orders add column if not exists payment_ref text;
create unique index if not exists orders_payment_ref_key on orders (payment_ref) where payment_ref is not null;
create index if not exists orders_status_created_idx on orders (status, created_at);

create table if not exists payment_webhooks (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  provider text not null default 'sepay',
  provider_txn_id text,                 -- id giao dịch của SePay
  order_code text,                      -- mã đơn LTCxxxxxx đọc được từ nội dung chuyển khoản
  amount_vnd bigint,
  result text not null,                 -- paid | paid_late | amount_mismatch | no_order | already_paid | closed | outgoing | assigned
  order_id uuid references orders(id),
  payload jsonb not null,
  resolved_by uuid references profiles(id),
  resolved_at timestamptz,
  note text
);
create unique index if not exists payment_webhooks_txn_key on payment_webhooks (provider, provider_txn_id) where provider_txn_id is not null;
create index if not exists payment_webhooks_open_idx on payment_webhooks (result, received_at) where resolved_at is null;
alter table payment_webhooks enable row level security;   -- chỉ service role

create table if not exists order_events (
  id bigserial primary key,
  order_id uuid not null references orders(id) on delete cascade,
  at timestamptz not null default now(),
  actor uuid references profiles(id),   -- null = hệ thống (webhook, tự hết hạn)
  from_status text,
  to_status text not null,
  note text
);
create index if not exists order_events_order_idx on order_events (order_id, at);
alter table order_events enable row level security;       -- chỉ service role
