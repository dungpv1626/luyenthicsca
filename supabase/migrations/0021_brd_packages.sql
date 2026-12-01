-- Gói theo BRD v1.1: B1/B2/B3 (Basic 1–3 môn tự chọn), P1 Premium, V1/V2 VIP. Thay mã gói Mức 2–5 của migration 0018.
-- Các đơn gói cũ chỉ là đơn thử nghiệm (0đ) nên được đổi sang mã mới tương đương để tài khoản thử vẫn dùng được.
-- plan_subjects: các môn học viên chọn (gói Basic, đúng số môn của gói); list_price_vnd: giá niêm yết lúc đặt (amount_vnd là số tiền phải trả).
alter table orders drop constraint if exists orders_plan_check;
alter table orders drop constraint if exists orders_plan_subject_check;
alter table orders add column if not exists plan_subjects text[];
alter table orders add column if not exists list_price_vnd integer;

update orders set plan = 'b1', plan_subjects = array[coalesce(plan_subject, 'math')] where plan in ('co_ban', 'theo_mon');
update orders set plan = 'p1' where plan = 'tron_bo';
update orders set plan = 'v2' where plan = 'dong_hanh';
update orders set plan_subject = null where plan is not null;

alter table orders add constraint orders_plan_check check (plan is null or plan in ('b1','b2','b3','p1','v1','v2'));
alter table orders add constraint orders_plan_subjects_check check (
  case
    when plan in ('b1','b2','b3') then plan_subjects is not null
      and cardinality(plan_subjects) = case plan when 'b1' then 1 when 'b2' then 2 else 3 end
      and plan_subjects <@ array['math','physics','chemistry','chinese']::text[]
    else plan_subjects is null
  end
);
