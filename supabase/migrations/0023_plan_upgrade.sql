-- Nâng cấp gói có quy đổi (BRD v1.1 mục 8.1, 10.3):
-- order_type: new = mua mới, renew = gia hạn cùng gói (cộng nối), upgrade = nâng cấp từ gói hạng thấp hơn.
-- credit_vnd: giá trị còn lại của gói cũ đã trừ vào đơn nâng cấp; credit_from: các đơn gói cũ sẽ kết thúc khi đơn này được kích hoạt.
-- ended_at: gói kết thúc sớm vì đã nâng cấp (quyền tính đến thời điểm này).
alter table orders add column if not exists order_type text not null default 'new';
alter table orders add column if not exists credit_vnd integer not null default 0;
alter table orders add column if not exists credit_from uuid[];
alter table orders add column if not exists ended_at timestamptz;
alter table orders drop constraint if exists orders_order_type_check;
alter table orders add constraint orders_order_type_check check (order_type in ('new', 'renew', 'upgrade'));
alter table orders drop constraint if exists orders_credit_check;
alter table orders add constraint orders_credit_check check (credit_vnd >= 0 and (credit_vnd = 0 or order_type = 'upgrade'));
