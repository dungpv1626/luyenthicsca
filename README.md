# Luyenthicsca – MVP giai đoạn 1

Hệ thống đánh giá và nâng cao năng lực CSCA: **Thi thử → Chấm điểm → AI phân tích → Luyện tập → Thi lại**.

**Stack:** Next.js (App Router) · TypeScript · Tailwind · Supabase (Auth + Postgres) · Claude API.

## Phạm vi MVP (theo tài liệu §XVII)
Homepage · Tài khoản (đăng ký/đăng nhập, hồ sơ, mục tiêu) · Question Bank (CRUD + quy trình Draft→Review→Approved) ·
Mock Test Engine (random đề, timer, tự lưu, nộp bài) · Chấm điểm tự động (Readiness Score) · AI Assessment (Claude, có fallback theo luật) ·
Thanh toán (đơn hàng + VietQR + webhook tự xác nhận / xác nhận tay) · Admin (Dashboard, Question Bank, Mock Test, Đơn hàng, Người dùng, phân quyền 5 vai trò) ·
Luyện tập theo môn/chủ đề/độ khó · Dashboard học sinh.

## Phase 2 (đã làm)
AI CSCA (hồ sơ năng lực, biểu đồ tiến bộ, bản đồ kỹ năng) · AI Study Plan (Claude lập lộ trình theo ngày, nhiệm vụ tự hoàn thành khi nộp bài) ·
AI Tutor (chat + hỏi từng câu trong kết quả, 30 lượt/ngày) · Câu đã sai · School & Scholarship Database (lọc, so sánh, đối chiếu hồ sơ, đăng ký tư vấn) ·
Academy (khóa học, bài giảng video/nội dung, quiz, tiến độ, mua khóa) · Admin: Analytics, Leads, CRUD trường/học bổng/khóa học/bài giảng/giáo viên.

Phase 3 (Adaptive Test, AI Question Generator, B2B/School Dashboard, Mobile App, API) và Blog chưa làm.

Database: chạy thêm `supabase/migrations/0002_phase2.sql` và (tùy chọn) `supabase/seed_phase2.sql`.
Seed trường **không chứa** mức chuẩn CSCA — nhập từ thông báo chính thức ở Admin → Trường.

## Chạy thử
```bash
npm install
cp .env.example .env.local   # điền khóa Supabase, Anthropic, ngân hàng
```
1. Tạo project Supabase → SQL Editor: chạy `supabase/migrations/0001_init.sql`, rồi (tùy chọn) `supabase/seed.sql` để có câu hỏi mẫu.
2. Authentication → tắt "Confirm email" nếu muốn đăng ký xong vào luôn khi thử nghiệm.
3. Đăng ký một tài khoản, rồi nâng thành admin:
   ```sql
   update profiles set role = 'super_admin' where id = (select id from auth.users where email = 'you@example.com');
   ```
4. `npm run dev` → http://localhost:3000

Kiểm tra: `npm run typecheck && npm test && npm run build`.

## Thanh toán
Đơn hàng sinh mã `LTCxxxxxx` làm nội dung chuyển khoản, hiển thị VietQR và thông tin chuyển khoản bằng chữ. Tài khoản nhận tiền (MBBANK 535 368 368, CÔNG TY TNHH NOVAPATH GLOBAL) cố định trong `src/lib/company.ts`, khớp Chính sách thanh toán; webhook SePay phải theo dõi đúng tài khoản này. Hai cách mở khóa đề:
- **Tự động:** cấu hình webhook của SePay (hoặc dịch vụ tương tự) trỏ tới `POST /api/payment/webhook` với header `Authorization: Apikey $PAYMENT_WEBHOOK_KEY`.
- **Thủ công:** Admin → Đơn hàng → "Xác nhận đã thu".

Có thể thay bằng cổng khác (PayOS, VNPay…) bằng cách gọi `markOrderPaid()` trong `src/lib/orders.ts`.

Xử lý theo BRD v1.1 mục 8.2, 9.2, 9.3 (**cần chạy migration `0022_payment_reconcile.sql`**):
- Webhook lưu nguyên bản vào `payment_webhooks`; mã giao dịch SePay duy nhất nên gửi lại nhiều lần không kích hoạt trùng; `orders.payment_ref` duy nhất nên một giao dịch không ghi cho hai đơn. Quy tắc thuần trong `src/lib/payment.ts` (có test).
- Đúng mã + đúng số tiền → kích hoạt; **lệch số tiền (thiếu hoặc thừa) → đơn `needs_review`**, không tự kích hoạt; không thấy đơn / đơn đã đóng → nằm trong hàng “Giao dịch chưa khớp đơn” ở Admin → Đơn hàng (gán tay vào đơn hoặc ghi chú đã xử lý).
- Đơn chờ quá 30 phút (`PAYMENT_WINDOW_MIN`) chuyển `expired` khi có người xem / tạo đơn (không cần cron); tiền về sau hạn đúng mã và số tiền vẫn kích hoạt.
- Mọi lần đổi trạng thái đơn ghi vào `order_events` (người làm, lý do); Admin → Đơn hàng có lọc theo trạng thái, tìm theo mã đơn / tên / SĐT, xem lịch sử.

## Công thức Readiness Score
`80% × độ chính xác (trọng số Easy 1 / Medium 1.5 / Hard 2) + 20% × tốc độ` (thời gian dự kiến ÷ thời gian thực). Xem `src/lib/scoring.ts`.

## Bảo mật
Đáp án đúng không bao giờ gửi xuống trình duyệt khi đang làm bài; bảng `questions` không có RLS policy (chỉ server/service role đọc).
Server kiểm tra quyền admin theo vai trò, từ chối đáp án nộp muộn quá hạn.
**Không commit `.env.local`; `SUPABASE_SERVICE_ROLE_KEY` chỉ dùng ở server.**

## Triển khai Cloudflare (Workers)
Dùng `@opennextjs/cloudflare`. Cần gói **Workers Paid** cho bản chạy thật (giới hạn CPU/kích thước của gói miễn phí quá thấp).
```bash
npm run cf:preview   # chạy thử bằng workerd (đặt khóa trong .dev.vars, không commit)
npm run cf:deploy    # build + deploy; cần CLOUDFLARE_API_TOKEN và CLOUDFLARE_ACCOUNT_ID.
                     # Script tạm gỡ .env.local để KHÔNG nhúng khóa bí mật vào mã Worker (OpenNext ghi mọi file .env* vào bundle).
```
Biến không bí mật nằm trong `wrangler.jsonc`. Khóa bí mật đặt bằng `npx wrangler secret put <TÊN>`:
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `PAYMENT_WEBHOOK_KEY`.
Chạy `npm run cf:build` khi đã có `.env.local`: biến `NEXT_PUBLIC_*` được nhúng vào bản build tại thời điểm build.


## Ngân hàng câu hỏi (4 môn × 300 câu, 3 ngôn ngữ Việt–Anh–Trung)
Migration: `0003a_enum.sql` rồi `0003b_question_bank.sql`; blueprint nháp: `seed_blueprint.sql` (cần đối chiếu đặc tả chính thức của CSCA).

Sinh câu hỏi GỐC bằng Claude, luôn vào hàng chờ duyệt (không bao giờ tự "Đã duyệt"):
```bash
node --env-file=.env.local scripts/generate-questions.mjs --pilot                 # lô thử 40 câu
node --env-file=.env.local scripts/generate-questions.mjs --fill --subject math --max 60   # lấp thiếu hụt theo blueprint (dư 30%)
node --env-file=.env.local scripts/generate-questions.mjs --reverify              # kiểm tra lại câu bị cờ
```
Mỗi câu: 3 ngôn ngữ tương đương → xáo trộn đáp án (đổi `[[X]]` trong lời giải) → giải độc lập → chống trùng → hàng chờ.
Giáo viên duyệt tại **Admin → Duyệt câu hỏi** (xem đủ 3 ngôn ngữ, duyệt/loại kèm lý do). Tiến độ: **Admin → Blueprint**.
Công thức dùng LaTeX `$...$` (KaTeX). Giải độc lập bằng cùng một model chỉ là bước sàng lọc, KHÔNG thay giáo viên.


## Khuôn câu hỏi tham số (Toán / Vật lý / Hóa học)

Ngoài câu do AI soạn, hệ thống có **57 khuôn** (`src/lib/templates/`): mỗi khuôn là một dạng bài có tham số; **đáp án và các đáp án nhiễu do mã tính** (không gọi API, không tốn tiền), đề + lời giải có đủ Việt–Anh–Trung.

- Sinh biến thể: `node --env-file=.env.local scripts/generate-from-templates.mjs --dry` (xem số lượng) · `--show <key>` (in thử) · `--publish` (ghi và công bố ngay).
- Mỗi khuôn chỉ lấy tối đa ½ số biến thể duy nhất (tối đa 100) để tránh đề na ná nhau; khuôn ít biến thể (<50) chỉ lấy 8.
- Giáo viên duyệt **theo khuôn** tại Admin → *Khuôn câu hỏi*: duyệt = xác nhận toàn bộ biến thể; loại = gỡ toàn bộ biến thể.
- Kiểm thử: `npm test` (mỗi khuôn sinh 400 biến thể: 4 đáp án khác nhau, đủ 3 ngôn ngữ, lời giải chứa đáp án đúng; đối chiếu các công thức bằng cách tính khác). Mọi công thức LaTeX sinh ra đã được KaTeX (strict) phân tích thử, 0 lỗi.
- Thêm khuôn mới: viết `add({ key, subject, topic, subtopic, difficulty, build })` trong `math.ts` / `physics.ts` / `chemistry.ts` / `extra.ts` (xác suất–thống kê, quang học, vật lý hiện đại, thí nghiệm hóa); `build` trả `null` khi tham số không hợp lệ.

### Góp ý sửa khuôn bằng AI (chạy nền trên GitHub Actions)

Giáo viên góp ý ở trang biến thể của khuôn (`/admin/templates/[key]#gop-y`); danh sách ở `/admin/gop-y-khuon`. **Cần chạy migration `0019_template_feedback.sql` và `0020_template_feedback_undo.sql`.**

1. **Soạn bản sửa** (`scripts/feedback/draft.mjs`, sự kiện `template-feedback-draft`): Claude (`FEEDBACK_MODEL`, mặc định `claude-opus-5-5`) sửa đúng khối `add({ key … })` của khuôn. Mã trả về qua `checkBlock` (`src/lib/template-patch.ts`: đúng khối, đúng key/môn, không dùng `process`/`import`/`fetch`/`eval`…), rồi chạy test khuôn + `tsc` trong tiến trình con không có khóa bí mật; tối đa 3 lần thử. Kết quả (tóm tắt, câu mẫu trước/sau cùng hạt giống, số câu sẽ cập nhật/gỡ/giữ) lưu vào `template_feedback.proposal`. Không đụng tới website.
2. **Áp dụng** (`scripts/feedback/apply.mjs`, sự kiện `template-feedback-apply`, sau khi giáo viên bấm *Áp dụng*): thay khối trong mã, kiểm tra lại, **commit + push lên nhánh chính**, cập nhật biến thể trong DB **tại chỗ, cùng hạt giống** (đáp án đúng giữ nguyên chữ cái, đề đã ghép không hỏng; câu đã sửa tay giữ nguyên; câu không còn hợp lệ bị gỡ), khuôn về “Giáo viên đã duyệt”, rồi `npm run cf:deploy`.
3. **Hoàn tác** (quản trị cấp cao, nút trên trang biến thể): cùng job áp dụng, đưa khối và các câu đã cập nhật về như trước.

Cấu hình: GitHub secrets `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; Cloudflare secret `GITHUB_DISPATCH_TOKEN` (fine-grained PAT, Contents: read & write) và var `GITHUB_REPO` trong `wrangler.jsonc`. Chạy tay: tab Actions → *Góp ý sửa khuôn* → *Run workflow*. Thử cục bộ không cần DB/AI: `node scripts/feedback/smoke.local.mjs`.

Vì job áp dụng đẩy commit lên nhánh chính, **trên máy làm việc hãy `git pull` trước khi commit tiếp**.

## Blueprint theo mô-đun đề cương CSCA

- `src/lib/syllabus.ts`: các **mô-đun theo đề cương** (Toán 4, Vật lý 5, Hóa học 4; Professional Chinese 3 nhóm theo cách ngân hàng phân loại), quy tắc gán mô-đun cho từng câu và hạn ngạch theo tỉ trọng. **Tỉ trọng là ước lượng**: đề cương không công bố số câu theo mô-đun. Cấu trúc mô-đun lấy từ các bài hướng dẫn đề cương 2025, chưa đối chiếu trực tiếp với file PDF chính thức.
- `questions.module`: khóa mô-đun, `out` = ngoài phần liệt kê của đề cương (vd tích phân, nhiệt hóa học, điện phân; vẫn dùng để luyện tập, không đưa vào đề mô phỏng).
- Gán lại mô-đun: `node --env-file=.env.local scripts/backfill-modules.mjs` (in luôn bảng phủ đề cương). Bộ sinh câu hỏi tự gán mô-đun cho câu mới.
- Đề mô phỏng lắp theo hạn ngạch mô-đun (`src/lib/assemble-modules.ts`); `--max-shift 2`: đề lệch quá 2 câu so với hạn ngạch thì không dựng. Dựng lại: `node --env-file=.env.local scripts/build-sim-exams.mjs --replace` (chỉ xóa đề chưa có lượt làm).
- Học viên: chi tiết đề mô phỏng hiện cơ cấu theo mô-đun; kết quả hiện đúng/sai theo mô-đun và nút luyện mô-đun yếu nhất; Luyện tập lọc được theo mô-đun. Quản trị: Admin → Blueprint có bảng phủ đề cương.

## Đề mô phỏng CSCA

Khác với các **mức luyện tập** (Mức 1–4, do chúng tôi đặt ra để học từ dễ đến khó; kỳ thi thật **không** chia cấp độ), đề mô phỏng bám khuôn của kỳ thi: Toán, Vật lý, Hóa học **48 câu / 60 phút**; Professional Chinese **80 câu / 90 phút**; mỗi môn một bài riêng, điểm quy đổi thang 100 (`src/lib/sim.ts`). Số câu và thời gian theo thông tin công bố; cơ cấu độ khó (30/50/20) là ước lượng của chúng tôi.

- Dựng đề: `node --env-file=.env.local scripts/build-sim-exams.mjs --dry` rồi chạy không `--dry`. Các đề không trùng câu với nhau; câu sinh từ khuôn tham số chỉ chiếm tối đa ½ số câu còn lại để đề đa dạng.
- Đề 01 mỗi môn: miễn phí và đã công bố. Các đề còn lại: **ẩn**, 49.000đ, chờ giáo viên duyệt mẫu.
- Trang kết quả của đề mô phỏng hiện điểm quy đổi thang 100, thời gian trung bình mỗi câu so với chuẩn thi thật.

## Blog SEO (kế hoạch 60 bài)

- Nguồn: `content/seo/*.docx` → `python3 scripts/seo_docx_to_json.py` (cần `pandoc`) → `content/seo/posts.json` → `node --env-file=.env.local scripts/import-seo-posts.mjs` (nhập bài mới ở trạng thái **nháp**, không ghi đè bài đã sửa; `--force` để ghi đè).
- Trang công khai: `/blog`, `/blog/[slug]` (title/meta riêng, canonical, Open Graph, JSON-LD Article + BreadcrumbList), `sitemap.xml`, `robots.txt`. Địa chỉ gốc SEO cố định ở `src/lib/seo.ts`.
- Quản trị: Admin → Blog SEO. Mỗi bài: Xem trước (chỉ nhân viên nội dung), Sửa, Lên lịch (hiển thị tự động 9:00 giờ Việt Nam vào ngày dự kiến), Công bố ngay, Gỡ về nháp.
- **Chặn công bố** khi bài còn “[CẦN XÁC MINH …]”, “[CHÈN …]”, “đội ngũ giáo viên”, “do bạn cung cấp” (xem `reviewFlags` trong `src/lib/blog-utils.ts`).

## Bộ đề theo cấp
4 cấp (`src/lib/levels.ts`): **1 Nền tảng** (dễ 70/TB 30/khó 0) · **2 Cơ bản** (40/50/10) · **3 Nâng cao** (15/50/35) · **4 Mô phỏng thi** (35/45/20).
Mỗi cấp có đề **theo môn** và đề **tổng hợp 4 môn**. Migration: `0004_levels.sql`.
- Admin → **Đề theo cấp**: chọn cấp, phạm vi, số đề, số câu, thời gian, giá → hệ thống lắp đề từ câu **Đã duyệt**
  (đúng cơ cấu độ khó, dàn đều chủ đề, không trùng câu giữa các đề cùng cấp). Đề tạo ở trạng thái ẩn, kiểm tra rồi **Công bố**.
- Thiếu câu → báo rõ môn nào thiếu bao nhiêu; có tùy chọn "nới lỏng" (bù độ khó/dùng lại câu) khi ngân hàng còn nhỏ.
- Học sinh: `/thi-thu` nhóm theo cấp, lọc theo môn, gợi ý cấp theo Readiness gần nhất, hiện điểm cao nhất đã đạt.
- Kích thước đề mặc định (30 câu/45′ theo môn; 15 câu mỗi môn/90′ tổng hợp) chỉ là gợi ý, cần chỉnh theo đặc tả chính thức.

## Blog SEO: nguồn bài và quy trình

- `content/seo/posts.json`: 17 bài chuyển từ tài liệu docx (`python3 scripts/seo_docx_to_json.py`; chạy lại sẽ ghi đè các sửa tay trong file này).
- `content/seo/posts-extra.json`: bài viết thêm, sinh từ `python3 scripts/seo_new_posts.py` (sửa nội dung trong script rồi chạy lại).
- Nhập vào DB (trạng thái nháp, không ghi đè bài đã có): `node --env-file=.env.local scripts/import-seo-posts.mjs`.
- Công thức `$...$` trong bài được KaTeX hiển thị (`src/components/Markdown.tsx`). Tránh `\,` trong công thức (Markdown coi là ký tự thoát), dùng `\ `.
- Trước khi công bố: đối chiếu lịch thi, lệ phí, danh sách điểm thi với csca.cn; admin hiển thị cảnh báo nếu bài còn dòng giữ chỗ hoặc câu chưa nên công bố.

## Đo lường website và SEO

- **Nguồn đăng ký (tự đo, không bên thứ ba):** `AttributionTracker` ghi nguồn truy cập đầu tiên (utm_source/medium/campaign, tên miền giới thiệu, trang đích) vào cookie `lt_attr` 30 ngày; `signUp` lưu vào `profiles.signup_source` (migration `0016_signup_source.sql`). Admin → Phân tích → “Nguồn đăng ký” cho biết nguồn và bài blog nào mang về đăng ký, người làm bài, người mua. Gắn `?utm_source=…&utm_medium=…` vào liên kết quảng cáo/bài đăng.
- **Cloudflare Web Analytics:** đặt `NEXT_PUBLIC_CF_BEACON_TOKEN` trong `.env.local` rồi triển khai lại (không có biến thì không gắn script).
- **Google Search Console:** đặt `NEXT_PUBLIC_GSC_VERIFICATION` (nội dung thẻ xác minh) rồi triển khai lại; sau đó gửi `https://luyenthicsca.edu.vn/sitemap.xml`.

## Lộ trình dạng đường ống (6 chặng)

`/lo-trinh` mở đầu bằng **đường ống nhiều chặng**: Đo năng lực → Đặt mục tiêu và lộ trình → Vá lỗ hổng theo chuyên đề → Luyện đề theo mức → Đề mô phỏng → Tổng duyệt trước ngày thi. Mỗi chặng có trạng thái (đã xong / đang ở đây / chưa tới), tiến độ và việc còn phải làm; máy bay chỉ chặng đang ở. Máy tính xếp ngang (thẻ xen kẽ trên/dưới), điện thoại xếp dọc; dashboard có bản thu nhỏ.

- Logic thuần: `src/lib/journey.ts` (có test). Ngưỡng chỉnh ở đầu file: `PRACTICE_GOAL` (6 buổi luyện chuyên đề), `LEVEL_GOAL` (3 đề theo mức), `LEVEL_PASS` (60/100), `SIM_GOAL` (2 đề mô phỏng). Điểm mục tiêu lấy từ lộ trình AI (mặc định 80).
- Dữ liệu: `src/lib/journey-data.ts` (bài đã nộp, hồ sơ, lộ trình, chủ đề yếu). Giao diện: `src/components/JourneyPipeline.tsx`.
- Chặng "Vá lỗ hổng" chỉ xong khi đủ buổi luyện VÀ hết chuyên đề yếu (dưới 60%); chặng "Luyện đề theo mức" cần 3 đề và đạt từ 60/100.

## Gói dịch vụ (theo BRD v1.1 và Chính sách giá)

- Định nghĩa gói, giá, thời hạn, hạn mức Gia sư AI: `src/lib/plans.ts`. **Phải khớp Chính sách giá đã khai với Bộ Công Thương** (test `src/lib/policies.test.ts` so bảng giá trong chính sách với `PLANS`). Giá niêm yết / giá khai trương (đang bán giá khai trương, `salePriceVnd`):
  FREE miễn phí (3 lượt AI/ngày) · **B1/B2/B3 Basic 1/2/3 môn** 149k/119k, 249k/199k, 349k/299k, 90 ngày: mọi cấp và đề mô phỏng của các môn **tự chọn** trong Toán, Lý, Hóa, Tiếng Trung, không đề tổng hợp (10 lượt) · **P1 Premium** 899k/699k, 90 ngày: mọi đề (30 lượt) · **V1 VIP Full 6 tháng** 1.900k/1.490k, 180 ngày và **V2 VIP Full 12 tháng** 2.900k/2.290k, 365 ngày: như Premium + hỗ trợ học tập, tư vấn du học (trang `/vip-support`) (100 lượt).
- Quyền = các đơn `paid` có `plan` còn hạn (`accessFrom`, `getAccess` trong `src/lib/entitlement.ts`). Hết hạn = kích hoạt + số ngày × 24 giờ; mua lại đúng gói (cùng môn) khi còn hạn thì **cộng nối** (`periodsFrom`). Mở đề trả phí theo tầng `subject` / `full` (`canOpenPaidTest`); `plansThatOpen` gợi ý gói ở đề đang khóa. Hoàn tiền (refunded) tự thu hồi quyền. Chặn mua gói hạng thấp hơn khi gói hạng cao còn hạn (`blockLowerPurchase`). **Nâng cấp có quy đổi** (BRD 10.3, `quotePurchase`, **cần migration `0023_plan_upgrade.sql`**): đang có gói hạng thấp hơn thì đơn mới là `upgrade`, trừ giá trị còn lại = số tiền thực trả × số ngày còn lại (làm tròn xuống) / tổng số ngày, tính cả kỳ cộng nối chưa tới; phải trả làm tròn lên bội 1.000đ, tối thiểu 10.000đ; gói tặng 0đ không quy đổi. Đơn lưu `order_type`, `credit_vnd`, `credit_from`; khi đơn được kích hoạt, `markOrderPaid` đặt `ended_at` cho các đơn cũ (quyền dừng ngay). Chỉ giữ một đơn nâng cấp chưa thanh toán.
- Trang `/bang-gia` (chọn môn bằng `SubjectPicker`), mua gói `buyPlanAction` (giá lấy ở server; đơn lưu `amount_vnd` = số tiền phải trả, `list_price_vnd`, `plan_subjects`). **Cần chạy migration `0021_brd_packages.sql`** (đổi mã gói cũ sang b1/p1/v2, thêm `plan_subjects`, `list_price_vnd`).
- Không bán đề lẻ; người đã mua lẻ trước đây vẫn giữ quyền (đơn `test_id` đã paid).
- Migration `0018_plans_policy.sql` (đã chạy): `orders.plan`, `profiles.terms_accepted_at`, `profiles.marketing_opt_in`.


## Hỗ trợ VIP (BRD mục 12)

Migration `0024_vip_support.sql` (đã chạy). Học viên gói V1/V2 còn hạn vào `/vip-support` (menu tài khoản → Hỗ trợ VIP): gửi yêu cầu theo 6 loại SUP01–06 kèm khung giờ mong muốn, trao đổi với nhân viên, xem số buổi tư vấn còn lại, đánh giá khi đã xử lý. Hết hạn VIP thì xem được yêu cầu cũ nhưng không gửi mới.
- Định mức (`src/lib/vip.ts`, có test): V1 = 2 buổi lộ trình, 1 định hướng du học, 1 rà soát hồ sơ; V2 = 4, 2, 1. Gia hạn cùng loại cộng đủ định mức; nâng cấp V1 → V2 cộng phần chênh lệch, giữ buổi đã dùng; buổi chưa dùng hết hạn cùng gói.
- Nhân viên (vai trò Quản trị cấp cao, Tư vấn / Kinh doanh) ở Admin → Hỗ trợ VIP: trả lời, đổi trạng thái (Mới gửi → Đã phân công → Đang xử lý → Chờ học viên → Đã xử lý → Đã đóng), nhận phụ trách, ghi nhận buổi tư vấn đã dùng (chặn khi hết buổi hoặc hết hạn VIP). Lịch tư vấn xác nhận thủ công. Chưa có đính kèm tài liệu (gửi qua Zalo).

## Ngưu AI (Gia sư AI hai chế độ)

**Migration `0025_tutor_mode.sql` cần chạy** (Supabase SQL Editor): thêm `profiles.tutor_mode` và `profiles.roast_consent_at`. Chưa chạy thì Ngưu AI vẫn hoạt động ở chế độ Nghiêm túc, chỉ chưa bật được Bố Đời.
- Hai chế độ: **Nghiêm túc** (xưng mình – bạn) và **Cợt nhả · Bố Đời** (xưng tao – mày, cà khịa lỗi sai nhưng vẫn giải đúng, đủ). Bật Bố Đời lần đầu phải tích ô "Tôi đã hiểu" (từ 16 tuổi, chỉ trêu cho vui); thời điểm đồng ý lưu ở `roast_consent_at`. Chế độ lấy ở máy chủ, trình duyệt không tự bật được.
- Lời dặn và giới hạn ở `src/lib/tutor-persona.ts` (có test): không chửi tục, không chê ngoại hình / gia đình / vùng miền / giới tính / hoàn cảnh; tin nhắn có dấu hiệu buồn, áp lực, xin dừng (`needsCare`) thì lượt đó trả lời nghiêm túc.
- Cá nhân hóa: tên gọi, mục tiêu, ngày thi, Readiness, chủ đề yếu/vững, lộ trình (việc hôm nay, số nhiệm vụ trễ) lấy ở `src/lib/tutor-context.ts`, nhớ 5 phút trong bộ nhớ Worker.
- Avatar `public/nguu/*.webp` (cắt từ ảnh gốc, ảnh gốc không đưa lên repo), chuyển động bằng CSS (`NguuAvatar`): thở, nghiêng đầu khi nghĩ, gật gù khi trả lời, lóe kính; Bố Đời có viền bốc hỏa. Có video biểu cảm thì thay trong `NguuAvatar`.
- Chi phí ghi vào `ai_spend` với nhãn `Gia sư AI` / `Gia sư AI · Bố Đời`; Quản trị → Phân tích đếm riêng lượt Bố Đời.

## Thông tin cá nhân học viên

**Migration `0026_profile_avatar.sql` cần chạy** (Supabase SQL Editor): cột `profiles.avatar_url` và Storage bucket `avatars` (công khai, 512 KB, chỉ ảnh). Trang `/tai-khoan` (menu tài khoản → Thông tin cá nhân): đổi họ tên, điện thoại, đối tượng, mục tiêu, ngày thi, ảnh đại diện (thu nhỏ 256×256 WEBP ở trình duyệt, máy chủ tải lên bằng service role). Chưa chạy migration thì vẫn sửa được thông tin, chỉ chưa đổi được ảnh.

## Ôn tập ngắt quãng (FSRS)

**Migration `0027_spaced_review.sql` cần chạy** (Supabase SQL Editor): bảng `review_cards` (mỗi câu học viên đã làm là một thẻ có hạn ôn) và `review_logs` (mỗi lượt ôn). Chưa chạy thì nộp bài vẫn bình thường, chỉ chưa có lịch ôn (trang `/on-tap` báo "đang chuẩn bị").

- Thuật toán FSRS-5, tham số mặc định (`src/lib/srs.ts`, có test): độ bền trí nhớ S và độ khó D cho từng câu; hẹn ôn khi xác suất còn nhớ chạm 90%; tối đa 90 ngày (ôn thi theo kỳ).
- Không bắt học viên tự chấm như Anki: mức nhớ suy ra lúc nộp bài (`rateAnswer`): sai = Quên, đúng nhưng quá 1,5× `est_time_sec` = Khó, đúng dưới 0,5× = Dễ, còn lại = Được. Mọi loại bài đều ghi (thi thử, luyện tập, lộ trình, ôn tập); mỗi câu tính một lần mỗi ngày (giờ Việt Nam). Ghi lỗi thì chỉ ghi nhật ký, không làm hỏng việc nộp bài (`recordReviews` trong `src/lib/srs-data.ts`).
- `/on-tap`: số câu đến hạn, chuỗi ngày ôn, biểu đồ 7 ngày tới; buổi ôn tối đa 20 câu (bài `practice` tiêu đề "Ôn tập ngắt quãng"). Mở cho mọi gói, không tính vào giới hạn 20 câu Dễ/ngày của gói Miễn phí. Thẻ "Ôn tập hôm nay" ở Tổng quan, liên kết ở `/luyen-tap`.
- Học viên cũ: `node --env-file=.env.local scripts/backfill-srs.mjs --dry` rồi bỏ `--dry` để dựng lịch ôn từ lịch sử làm bài (chỉ cho học viên chưa có thẻ; chạy lại không trùng).
- Giai đoạn sau: nhiệm vụ "Ôn câu đến hạn" trong lộ trình, Ngưu AI nhắc câu đến hạn, chọn tỷ lệ muốn nhớ, tối ưu tham số theo `review_logs`, thẻ ghi nhớ từ vựng/công thức.

## Thẻ ghi nhớ (flashcard kiểu Anki)

**Migration `0028_flashcards.sql` cần chạy**: bảng `flashcards` (nội dung thẻ), `flashcard_state` (lịch ôn FSRS từng học viên), `flashcard_logs` (mỗi lần tự chấm). Chưa chạy thì `/the-ghi-nho` báo "đang chuẩn bị".

- Bộ thẻ cố định trong `src/lib/flashcards.ts` (`DECKS`): Từ vựng tiếng Trung khoa học, Từ vựng tiếng Trung xã hội, Công thức Toán, Công thức Vật lý, Công thức và phản ứng Hóa học.
- Học viên (`/the-ghi-nho`, mọi gói): nhìn mặt trước → Lật (phím Cách) → tự chấm Quên / Khó / Được / Dễ (phím 1–4), dưới mỗi nút hiện khoảng ôn kế tiếp. Lịch ôn dùng chung FSRS (`srs.ts`); thẻ đến hạn trước, tối đa 20 thẻ mới mỗi ngày, 50 thẻ mỗi buổi; bấm Quên thì thẻ quay lại cuối buổi (chỉ lần chấm đầu được tính).
- Nội dung: AI soạn nháp bằng `node --env-file=.env.local scripts/generate-flashcards.mjs --deck zh_sci --count 60` (`--dry` chỉ in, vẫn gọi AI; `--all` mọi bộ; `--budget-usd`; tính vào trần `AI_TOTAL_CAP_USD`). Thẻ AI vào mục **Chờ duyệt** ở `/admin/the-ghi-nho` (super_admin, content_manager, giáo viên đúng môn), không bao giờ tự duyệt. Nhân viên cũng nhập tay được: mỗi dòng `mặt trước | mặt sau | ghi chú` hoặc dán từ Excel.

## Chính sách và tờ khai Bộ Công Thương

- 9 văn bản gốc: `Chinh_sach_rieng/*.docx`; nội dung trên website: `src/content/policies.ts`, trang dùng chung `src/components/PolicyPage.tsx`, mỗi văn bản một đường dẫn:
  `/chinh-sach-bao-mat`, `/giai-quyet-khieu-nai`, `/chinh-sach-gia`, `/chinh-sach-thanh-toan`, `/dieu-khoan-su-dung`, `/chinh-sach-hoan-tien`, `/chinh-sach-cung-cap-dich-vu`, `/ho-tro-truc-tuyen`, `/quyen-va-nghia-vu`.
- Phiếu thông tin Mẫu 01: `Phieu_thong_tin_Mau_01_luyenthicsca.edu.vn_v3.docx`. Thông tin doanh nghiệp hiển thị ở chân trang: `src/lib/company.ts`.
- Đổi giá/gói/tài khoản ngân hàng thì đổi đồng thời: chính sách (Word + `policies.ts`), phiếu Mẫu 01, `plans.ts`/`company.ts`. `npm test` báo lỗi nếu bảng giá hoặc tài khoản trong chính sách lệch với website.
- Đăng ký tài khoản bắt buộc tích đồng ý Điều khoản và Chính sách bảo mật (lưu `terms_accepted_at`, tùy chọn nhận tin `marketing_opt_in`).
