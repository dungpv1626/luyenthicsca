-- Thông tin cá nhân: ảnh đại diện học viên (trang /tai-khoan). Chạy trong Supabase SQL Editor; chạy lại không lỗi.
alter table profiles add column if not exists avatar_url text;
comment on column profiles.avatar_url is 'Ảnh đại diện (đường dẫn công khai trong Storage bucket avatars)';

-- Kho ảnh đại diện: công khai để hiển thị, chỉ máy chủ (service role) được ghi; giới hạn 512 KB, chỉ ảnh.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;
