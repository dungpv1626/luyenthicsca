-- Ngưu AI: chế độ gia sư (nghiêm túc / cợt nhả "Bố Đời") và bằng chứng học viên đã đồng ý bật chế độ cợt nhả.
-- Chạy trong Supabase SQL Editor. Chạy lại không lỗi.
alter table profiles add column if not exists tutor_mode text not null default 'serious';
alter table profiles add column if not exists roast_consent_at timestamptz;
do $$ begin
  alter table profiles add constraint profiles_tutor_mode_check check (tutor_mode in ('serious', 'roast'));
exception when duplicate_object then null; end $$;
comment on column profiles.tutor_mode is 'Chế độ Ngưu AI: serious | roast (chỉ bật được khi đã có roast_consent_at)';
comment on column profiles.roast_consent_at is 'Thời điểm học viên tích ô "Tôi đã hiểu" để bật chế độ cợt nhả (bằng chứng đồng ý)';
