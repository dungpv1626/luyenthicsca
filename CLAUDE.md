# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Luyenthicsca is a Vietnamese exam-prep platform for the CSCA (China Scholastic Competency Assessment): mock test → scoring → AI analysis → practice → retest. UI text, code comments, commit messages and the README are in Vietnamese; keep new user-facing text and commits in Vietnamese. Routes use Vietnamese slugs (`/thi-thu`, `/luyen-tap`, `/lo-trinh`, `/bang-gia`, …). The README is the detailed feature log; read the relevant section before changing a feature.

## Commands

```bash
npm run dev          # next dev on :3000 (needs .env.local, see .env.example)
npm run typecheck    # tsc --noEmit
npm test             # node --test over src/lib/*.test.ts and src/lib/templates/*.test.ts
npm run build
```
Full check before committing: `npm run typecheck && npm test && npm run build`.

- Tests use Node's built-in runner running `.ts` directly (type stripping), so test files import siblings with the `.ts` extension (`import { x } from "./plans.ts"`). Run one file: `node --test src/lib/plans.test.ts`. Filter by name: add `--test-name-pattern "<regex>"`.
- Only pure logic in `src/lib` is tested; keep testable logic free of Supabase/Next imports (e.g. `journey.ts` pure vs `journey-data.ts` DB fetching, `plans.ts` pure vs `entitlement.ts` DB).
- Maintenance scripts in `scripts/` run against the real DB: `node --env-file=.env.local scripts/<name>.mjs` (question generation, template variants, building sim/level exams, module backfill, SEO import, AI spend ledger). Most support `--dry`; prefer it first.

## Architecture

- **Next.js 16 App Router + React 19, TypeScript, Tailwind v4.** Next APIs differ from older versions (see AGENTS.md). The project deliberately uses `src/middleware.ts` (not `proxy.ts`) to refresh the Supabase session because it is more stable on Cloudflare; it also sets an `x-pathname` header and skips `/api/payment`.
- **Mutations are Server Actions** in `src/app/*-actions.ts` (`actions.ts`, `exam-actions.ts`, `order-actions.ts`, `plan-actions.ts`, `tutor-actions.ts`, …) and `src/app/admin/*actions.ts`. API routes: the payment webhook `src/app/api/payment/webhook/route.ts` Ngưu AI streaming answers `src/app/api/tutor/route.ts` and text-to-speech `src/app/api/tts/route.ts` (routes, not Server Actions: Server Actions run one at a time per page and cannot stream, so slow AI/TTS would block the next question).
- **Supabase, two clients:** `src/lib/supabase/server.ts` (cookie/session-bound, used for auth) and `src/lib/supabase/admin.ts` `adminDb()` (service role, bypasses RLS). Almost all data access goes through `adminDb()`, so authorization is enforced in code: `getMe`/`requireMe` and role checks via `ADMIN_AREAS` in `src/lib/auth.ts` (5 admin roles + student). The `questions` table has no RLS policies; correct answers must never be sent to the browser during an exam (`src/lib/exam.ts`, `ExamRunner`).
- **Schema** lives in ordered SQL files `supabase/migrations/NNNN_*.sql`, applied manually in the Supabase SQL editor (no migration tool). New schema change = new numbered file; mention in the README that it must be run.
- **Exams:** `exam.ts` picks questions, creates/submits attempts; `scoring.ts` computes Readiness Score (80% weighted accuracy + 20% speed); `sim.ts` handles CSCA-format simulation exams (scaled to 100); `levels.ts` defines practice levels 1–4 with difficulty mixes; `assemble.ts` / `assemble-modules.ts` assemble exams by difficulty mix / syllabus-module quotas (`syllabus.ts`).
- **Question bank:** AI-generated questions (always land in a review queue, never auto-approved) plus parametric templates in `src/lib/templates/` (`add({ key, subject, topic, subtopic, difficulty, build })`; answers and distractors computed in code, text in Vietnamese/English/Chinese; `build` returns `null` for invalid params). Math uses LaTeX `$...$` rendered by KaTeX; avoid `\,` in Markdown content (use `\ `).
- **AI (Claude via `@anthropic-ai/sdk`):** `src/lib/ai.ts` always has a rule-based fallback (`ruleReport`) when there's no API key or the call fails. Model comes from `ANTHROPIC_MODEL`. Spend is tracked in the `ai_spend` table.
- **Monetization:** packages per BRD v1.1 (`BRD_CSCA_v1.1.docx`) in `src/lib/plans.ts`: FREE, B1/B2/B3 Basic with 1/2/3 student-chosen subjects (90 days), P1 Premium (90 days), V1/V2 VIP Full (180/365 days); list price plus launch price (`salePriceVnd`, currently charged). Prices and durations are legally published in the policy pages (`src/content/policies.ts`) and the Ministry of Industry and Trade filing, so change them together; `src/lib/policies.test.ts` enforces the match. Access is derived from `paid` orders with `plan`/`plan_subjects` (`accessFrom` + `getAccess` in `src/lib/entitlement.ts`; same-plan repurchase stacks), no subscriptions table yet. Payment is VietQR bank transfer to the account in `src/lib/company.ts` with order code `LTCxxxxxx`; `markOrderPaid()` in `src/lib/orders.ts` is the single place that marks orders paid (webhook or admin manual confirm).
- **Styling:** design tokens are defined in `@theme` in `src/app/globals.css` (`brand`, `navy`, `ink`, `canvas`, `surface`, `muted`, `success`/`warning`/`danger`, …) with light/dark theming; use token classes, not hard-coded colors.
- **Blog/SEO:** content from `content/seo/*.json` imported as drafts; `reviewFlags` in `src/lib/blog-utils.ts` blocks publishing posts with placeholders. Canonical site URL is fixed in `src/lib/seo.ts`.

## Deployment (Cloudflare Workers via OpenNext)

- `npm run cf:preview` (local workerd; secrets in `.dev.vars`), `npm run cf:deploy` (needs `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).
- OpenNext bakes every `.env*` file into the bundle, so `scripts/cf-deploy.mjs` temporarily moves `.env.local` aside and exposes only `NEXT_PUBLIC_*`. Don't bypass it with a raw `opennextjs-cloudflare deploy`. Secrets are set with `npx wrangler secret put <NAME>`; non-secret vars live in `wrangler.jsonc`. `NEXT_PUBLIC_*` values are inlined at build time.
- Production needs the Workers Paid plan (free-tier CPU/size limits are too low).
- `cf-deploy.mjs` uses `shell: true` on Windows (npx is `npx.cmd`). Migrations are applied by hand (Supabase SQL editor, or a transactional `pg` script with the DB password); `.env.local` is not present on the dev machine.

## Trạng thái dự án (cập nhật 02/12/2026)

Nhánh làm việc và triển khai: `claude/serene-turing-cvhqs0` (cũng là nhánh chính). Commit đã triển khai gần nhất: `e845fde` (Cloudflare version `e29640d7`, Ngưu AI mượt hơn: chia đoạn giọng tăng dần, prompt caching, avatar không chớp). Migration đã chạy trên DB thật: tới **0025**; **0026 (ảnh đại diện) chưa xác nhận đã chạy**. Job GitHub Actions có thể đẩy commit lên nhánh chính, nên `git pull` trước khi commit. Xem nhật ký Worker trực tiếp: `npx wrangler tail luyenthicsca --format json` (wrangler đã đăng nhập OAuth trên máy).

### Đã hoàn thành và đang chạy trên luyenthicsca.edu.vn
- **Nhân viên tách khỏi giao diện học viên:** nhân viên vào thẳng `/admin`, học viên dùng `requireStudent` (`src/lib/auth.ts`), đổi mật khẩu nhân viên ở `/admin/doi-mat-khau`. Giáo viên chỉ làm môn được gán (`profiles.review_subjects`, `src/lib/reviewer.ts`).
- **Duyệt theo rủi ro** (`/admin/review`): Chờ duyệt · Kiểm tra mẫu lô (`src/lib/batch-sample.ts`) · Báo lỗi từ học viên; chọn lại đáp án khi duyệt (phím 1–4). Trang biến thể khuôn có tab “Cần soi”; trang sửa câu hỏi có xem trước KaTeX, 3 ngôn ngữ, báo lỗi LaTeX.
- **Góp ý sửa khuôn bằng AI** (commit 38f5832, migration 0019 + 0020): giáo viên góp ý → GitHub Actions (`.github/workflows/template-feedback.yml`, `scripts/feedback/draft.mjs`, model `claude-opus-5-5`) soạn bản sửa + câu mẫu trước/sau → giáo viên Áp dụng / Chưa ổn → `scripts/feedback/apply.mjs` commit, cập nhật biến thể tại chỗ, triển khai → quản trị cấp cao Hoàn tác. Logic thuần ở `src/lib/template-patch.ts`, `src/lib/template-feedback.ts`. Secrets đã đủ. **Chưa chạy thử đầu cuối lần nào.**
- **Bảng giá theo BRD v1.1** (commit 675b3b4, migration 0021): FREE, B1/B2/B3 Basic 1/2/3 môn tự chọn trong 4 môn (gồm Tiếng Trung) 90 ngày, P1 Premium 90 ngày, V1/V2 VIP 180/365 ngày; bán giá khai trương (`salePriceVnd`); cộng nối khi gia hạn; chặn mua gói thấp hơn; Gia sư AI 3/10/10/10/30/100/100 lượt/ngày. Chính sách 03/05/06 (web `src/content/policies.ts` + Word `Chinh_sach_rieng/`) đã cập nhật; `policies.test.ts` chặn lệch giá.
- **Thanh toán P0** (commit 7b3db48, migration 0022, `src/lib/payment.ts`, `src/lib/orders.ts`): đơn chờ quá 30 phút → hết hạn (lười, `expireStaleOrders`); lệch số tiền → Cần kiểm tra; lưu mọi webhook SePay (`payment_webhooks`, chống trùng mã giao dịch); tiền về muộn đúng mã vẫn kích hoạt; quản trị đối soát giao dịch chưa khớp, lọc/tìm đơn, lịch sử trạng thái (`order_events`). `markOrderPaid()` vẫn là nơi duy nhất đánh dấu đã thanh toán.
- **Nâng cấp có quy đổi** (BRD 10.3, commit ada882b, migration 0023): `quotePurchase` trong `src/lib/plans.ts` trừ giá trị còn lại của gói cũ (tiền thực trả × ngày còn lại / tổng ngày), làm tròn 1.000đ, tối thiểu 10.000đ; gói cũ kết thúc (`ended_at`) khi đơn nâng cấp kích hoạt.
- **Hỗ trợ VIP** (BRD 12, commit b42e680, migration 0024): học viên V1/V2 còn hạn ở `/vip-support` gửi yêu cầu 6 loại SUP01–06 kèm khung giờ, trao đổi, xem buổi tư vấn còn lại, đánh giá; nhân viên (super_admin, sales) ở `/admin/vip` trả lời, đổi trạng thái, nhận phụ trách, ghi nhận buổi đã dùng. Định mức V1: 2 lộ trình / 1 định hướng / 1 rà soát; V2: 4/2/1; gia hạn cộng đủ, nâng cấp V1→V2 giữ buổi đã dùng (`src/lib/vip.ts`). **Chưa thử khi đăng nhập trên trang thật.**
- **Sửa lỗi 1102 (Worker quá giới hạn CPU) ở `/luyen-tap`** (commit d0d1d29): `topicStats()` (`src/lib/topic-stats.ts`) gộp câu theo (môn, chủ đề, chủ đề con) trước khi `classify`, nhớ kết quả 5 phút trong bộ nhớ Worker, trả thêm `rawTopics` cho bộ lọc (bỏ truy vấn thừa chỉ lấy được 1.000 câu). **Chưa xác nhận hết lỗi khi đăng nhập.**
- **Hồ sơ Bộ Công Thương:** 9 trang chính sách, thông tin doanh nghiệp ở chân trang (`src/lib/company.ts`), ô đồng ý điều khoản khi đăng ký. Phiếu `Phieu_thong_tin_Mau_01_..._v5.docx` (giá BRD) chỉ có ở máy, không đưa lên repo.
- **Thanh toán:** VietQR về MBBANK 535 368 368 (CÔNG TY TNHH NOVAPATH GLOBAL). Webhook `https://luyenthicsca.edu.vn/api/payment/webhook`, xác thực API Key = secret `PAYMENT_WEBHOOK_KEY`.
- **Giao diện học viên (01/12):** Gia sư AI thành thẻ nổi đỏ ở mép phải (`TutorDock`); menu học viên Tổng quan · Thi thử (nổi bật) · Luyện tập · Lộ trình · Khám phá; Hồ sơ năng lực trong menu tài khoản; giao diện sáng mặc định; đề miễn phí có nhãn 🎁. Gộp lộ trình vào Tổng quan đã thử và **hoàn tác** (người dùng không thích).
- **Hành trình 6 chặng dạng bản đồ chỉ đường** (`src/components/JourneyPipeline.tsx`, client): đường uốn lượn, ghim màu, đã đi / đang đi / sắp đi, rê chuột nhảy ghim + vầng sáng; điện thoại là đường dọc. Có ở `/lo-trinh` và **trang chủ** (thay khối 5 bước, dữ liệu ví dụ `SAMPLE_JOURNEY`, tự chạy minh họa).
- **Luyện tập:** đọc đủ ngân hàng câu theo trang 1.000 dòng (`fetchPool` trong `src/lib/exam.ts`); chọn câu thông minh (`src/lib/practice-pick.ts`: ưu tiên câu chưa làm đúng 14 ngày, tỉ lệ dễ/TB/khó theo độ chính xác, xếp dễ → khó); thẻ chuyên đề có nút 10/20 câu; trang kết quả buổi luyện có thẻ "Bước tiếp theo". **Giới hạn theo gói** (`src/lib/practice-limit.ts`): Miễn phí **20 câu Dễ/ngày**, Basic không giới hạn ở môn đã chọn (môn khác như Miễn phí), Premium/VIP không giới hạn; luyện lại câu sai không tính; nhiệm vụ lộ trình ở môn chưa mở chỉ câu Dễ và làm một lần.
- **Ngưu AI** (gia sư AI, avatar con bò, `public/nguu/`), migration 0025:
  - Hai chế độ (`src/lib/tutor-persona.ts`, có test): **Nghiêm túc** (mình – bạn) và **Cợt nhả · Bố Đời** (tao – mày, cà khịa lỗi sai rồi giảng đúng, kho câu khịa mẫu, từ lóng sạch). Bật Bố Đời phải tích ô "từ 16 tuổi, đã hiểu" (lưu `profiles.roast_consent_at`). Cấm chửi tục và biến thể nói tránh, cấm nhắc lại lời tục của học sinh; tin nhắn buồn/áp lực/xin dừng (`needsCare`) thì lượt đó nghiêm túc. Chế độ đọc ở máy chủ, không tin trình duyệt.
  - Biết tên gọi (nhận ra họ khi tên viết kiểu "Dũng Phạm"), mục tiêu, ngày thi, Readiness, chủ đề yếu/vững, lộ trình hôm nay (`src/lib/tutor-context.ts`, nhớ 5 phút).
  - Trả lời **chảy** qua route `src/app/api/tutor/route.ts` (chữ hiện dần); phần chuẩn bị dùng chung ở `src/lib/tutor-run.ts`; giữ chỗ lượt bằng cập nhật có điều kiện, lỗi khi chưa có chữ thì trả lượt; câu trả lời rỗng (mô hình từ chối giọng khịa) thì tự hỏi lại ở chế độ nghiêm túc, vẫn rỗng thì trả lượt. Giới hạn Claude 40 giây, thử lại 1 lần. Công thức viết LaTeX, hiển thị bằng `ChatMarkdown` (Markdown + KaTeX).
  - Avatar **7 video biểu cảm** (`public/nguu/v/*.mp4`, 384px; idle/thinking lặp, explain/roast/facepalm/proud/shock phát một lần và nối liên tục trong lúc đọc), ảnh tĩnh cho cỡ nhỏ.
  - **Giọng đọc** qua route `src/app/api/tts/route.ts` + `src/lib/tts.ts` (Google Cloud TTS): **⚡ Nhanh** = Neural2 (mặc định, liền mạch) và **🎭 Diễn** = Gemini-TTS (`gemini-2.5-flash-tts`; Bố Đời giọng Fenrir xéo xắt, Nghiêm túc Sulafat; giọng Hà Nội; ký hiệu diễn xuất `[sigh]` `[scoffs]`…). Gemini đăng nhập bằng service account (`src/lib/google-auth.ts`, ký JWT bằng WebCrypto). Chia đoạn (`ttsPlan` trong `src/lib/tts-text.ts`, đọc ký hiệu toán bằng chữ), tạo song song tối đa 3–4 đoạn ngay khi chữ chắc chắn, một giọng cho cả câu, giọng theo chế độ lưu ở máy chủ, 429 thì chờ thử lại; tối đa 3.000 ký tự/lần, 40.000 ký tự/ngày/học viên. Tốc độ 1×/1.25×/1.5×.
  - **Màn hình 📞 Gọi Ngưu AI** (`src/components/NguuCall.tsx`, portal toàn màn hình): video to, vòng sáng, dòng trạng thái, bong bóng chat có nhãn theo thứ tự (bạn đang nói → bạn hỏi → Ngưu AI đang trả lời → câu đang đọc), sóng âm, lịch sử chat, micro tiếng Việt nghe liên tục (`useListen.ts`: gửi sau 2,5 giây im lặng hoặc khi bấm micro), nói chuyện liên tục rảnh tay, gõ chữ dự phòng. Bật Bố Đời là vào màn hình gọi. Khi gọi, câu trả lời ngắn kiểu nói chuyện; chế độ Nghiêm túc dùng Haiku 5.5 (`ANTHROPIC_FAST_MODEL`), Bố Đời dùng model chính.
  - Đếm lượt hỏi chính xác (thanh đo lượt), lấy lại trạng thái khi mở thẻ / quay lại tab (lỗi thì giữ trạng thái cũ); Quản trị → Phân tích có mục Gia sư AI (lượt, chi phí, lượt Bố Đời).
- **Thông tin cá nhân** `/tai-khoan` (migration **0026**, bucket `avatars`): đổi họ tên, điện thoại, đối tượng, mục tiêu, ngày thi, ảnh đại diện (thu nhỏ 256px WEBP ở trình duyệt); ảnh hiện ở nút tài khoản.

### Khóa và cấu hình ngoài repo (Cloudflare secrets)
- `ANTHROPIC_API_KEY` (khóa `sk-ant-api03-…`; khóa cũ là loại `sk-ant-usr-` nên bị 401, đã thay 02/12), `GOOGLE_TTS_KEY` (API key chỉ cho Cloud Text-to-Speech), `GOOGLE_SA_JSON` (khóa JSON của service account `nguu-ai-tts@luyenthicsca`, vai trò Agent Platform user, dùng cho Gemini-TTS). Biến không bí mật ở `wrangler.jsonc`: `ANTHROPIC_MODEL`; có thể thêm `ANTHROPIC_FAST_MODEL`, `GOOGLE_TTS_MODEL`.
- Google Cloud project `luyenthicsca`: đã bật Cloud Text-to-Speech API và Agent Platform API.

### Tài khoản và dữ liệu (ngoài repo)
- Danh sách tài khoản: `Documents/Danh-sach-tai-khoan-luyenthicsca.xlsx` và bản PDF (7 học viên theo 7 gói + 7 nhân viên, có mật khẩu; không đưa vào repo, không chép mật khẩu vào chat).
- `Documents/tao-lai-don-thu-nghiem-goi-BRD.sql` tạo đơn `TEST-B1…TEST-V2` (0đ). **Chưa biết người dùng đã chạy chưa.** Cột quyền lợi VIP trong Excel còn ghi “hỗ trợ qua Zalo”, cần sửa.
- Ở gốc repo có các tệp **không được commit**: `Avatar Ngưu AI.jpg` (4800px), thư mục `Video Ngưu AI/` (video gốc), `Ôn CSC A/`, `Ôn CSC A.zip`.

### Bước tiếp theo
1. **An toàn khóa (người dùng làm, gấp):** đổi khóa service account `nguu-ai-tts` (khóa `88dbbd1e…` đã lọt vào hội thoại qua VS Code), dán khóa mới vào `GOOGLE_SA_JSON`, xóa khóa cũ và tệp JSON trong Downloads; xóa 2 biến rác trên Cloudflare: `ANTHROPIC_API_KEY.` và biến có tên là chuỗi `sk-ant-usr-…` (lộ khóa trong tên), rồi vô hiệu khóa `sk-ant-usr-…`; reset hoặc xóa OAuth client Google có secret `GOCSPX-…` từng dán vào chat.
2. Chạy migration **0026** (nếu chưa) và thử đổi ảnh đại diện.
3. **Giọng đọc Ngưu AI:** theo dõi độ trễ Gemini (8–16 giây/đoạn, có lúc 30+ giây do 429); xin Google tăng hạn mức (IAM → Quotas). Người dùng chưa trả lời: có cho Bố Đời mặc định giọng 🎭 Diễn không. Theo dõi nhật ký `tutor empty reply` để biết Bố Đời có hay bị từ chối không.
4. Kiểm tra khi đăng nhập: `/luyen-tap` (lỗi 1102, giới hạn 20 câu Dễ), luồng VIP, màn hình gọi trên điện thoại (Safari iPhone không nhận giọng ổn định).
5. Thiết lập SePay webhook (nếu chưa) và chuyển thử một khoản nhỏ để kiểm tra kích hoạt tự động.
6. Chạy thử đầu cuối góp ý sửa khuôn: một góp ý nhỏ, xem log Actions, câu trước/sau, số câu ảnh hưởng (nếu “giữ nguyên vì sửa tay” gần bằng tổng thì `packVariant` lệch dữ liệu cũ), thử Áp dụng và Hoàn tác.
7. Ngưu AI giai đoạn tiếp: trang giới thiệu `/nguu-ai` (đã có video `*-full.mp4`), nút báo cáo từng tin nhắn, thẻ chia sẻ câu khịa.
8. Phần BRD còn lại: giới hạn suất giá khai trương, mã giảm giá, nhắc hạn qua email, hạn mức AI theo tháng, đính kèm tài liệu VIP, giới hạn 2 thiết bị, dashboard doanh thu + xuất Excel, đổi môn Basic, hóa đơn điện tử.
9. `pickQuestions` đọc tối đa 12.000 câu; ngân hàng lớn hơn thì chuyển sang chọn ngẫu nhiên trong DB.
10. Cập nhật sổ tay giáo viên + PDF (Kiểm tra mẫu lô, góp ý khuôn).
11. Việc của người dùng: nộp lại phiếu Mẫu 01 v5; giá khai trương cần thời hạn; hỏi pháp lý về “tư vấn du học” và chuyển dữ liệu ra nước ngoài (Supabase ở Pháp, Anthropic và Google ở Mỹ; Ngưu AI gửi câu hỏi và nội dung đọc tới Google); cân nhắc chuyển repo sang private; chỉ gắn biểu tượng Bộ Công Thương sau khi có link online.gov.vn.

### Quyết định quan trọng và lý do
- **Không bắt giáo viên duyệt từng câu** (≈6.600 câu ≈ 110 giờ): duyệt khuôn, kiểm tra mẫu ngẫu nhiên theo lô (băm FNV-1a + MurmurHash3, không cần bảng lưu, cùng môn thấy cùng mẫu), xử lý báo lỗi.
- **Đổi sang bảng giá BRD v1.1 (người dùng chọn 01/12/2026)** dù đã khai giá cũ với Bộ Công Thương: phải nộp lại hồ sơ. Đã chốt: Tiếng Trung là một môn Basic; bán giá khai trương ngay (chưa giới hạn suất/ngày kết thúc); bán VIP ngay.
- **Giá, thời hạn gói và tài khoản ngân hàng phải khớp văn bản đã khai**; `policies.test.ts` chặn lệch. Quyền lợi từng gói (`tier`, định mức VIP) chỉnh được mà không khai lại, nhưng định mức VIP đã ghi trên trang nên đổi phải cân nhắc.
- **Quyền suy ra từ đơn đã thanh toán**, không có bảng đăng ký riêng; không bán đề lẻ; đơn thử nghiệm ghi 0đ để không sai doanh thu.
- **Thanh toán:** một giao dịch chỉ ghi cho một đơn (unique `payment_ref` + unique mã giao dịch webhook) để chống kích hoạt trùng; lệch tiền đưa vào Cần kiểm tra thay vì tự kích hoạt; hết hạn đơn làm “lười” khi đọc vì Worker không có cron.
- **Nâng cấp tính theo tiền thực trả**, không theo giá niêm yết, để không hoàn quá số khách đã trả; tối thiểu 10.000đ theo BRD.
- **Hỗ trợ VIP không có đính kèm tệp ở giai đoạn này** vì giấy tờ (học bạ, hộ chiếu) cần kho riêng có nhật ký truy cập; tạm gửi qua Zalo. Lịch tư vấn xác nhận thủ công (BRD giai đoạn 1). Định mức tính theo chuỗi VIP liên tục để nâng cấp không reset buổi đã dùng.
- **Trang nặng phải nhớ kết quả trong bộ nhớ Worker** (TTL ngắn) thay vì đếm cả ngân hàng câu hỏi mỗi lượt: Worker giới hạn CPU mỗi request (lỗi 1102); số câu đổi chậm nên trễ 5 phút chấp nhận được.
- **AI không tự đưa code lên website**: khuôn là code chạy trong Worker, một lỗi làm sai hàng trăm câu, nội dung góp ý là dữ liệu do người gõ (rủi ro chèn lệnh). AI chỉ soạn, phải qua `checkBlock` + test, chạy trong tiến trình con không có khóa; giáo viên đúng môn bấm Áp dụng; có nhật ký và hoàn tác. Áp dụng = cập nhật biến thể tại chỗ cùng hạt giống (giữ chữ cái đáp án, không hỏng đề đã ghép, giữ câu sửa tay). Job áp dụng xử lý cả hàng chờ mỗi lần chạy vì GitHub hủy lần chạy đang xếp hàng.
- **Repo công khai:** không commit BRD, phiếu Mẫu 01 (đã thêm vào `.gitignore`), danh sách tài khoản hay mật khẩu.
- **An toàn vận hành:** đăng nhập trang thật bằng mật khẩu do người dùng tự làm; migration do người dùng chạy trong Supabase SQL Editor; commit/push/triển khai và ghi DB thật chỉ khi người dùng yêu cầu rõ; không vượt qua `scripts/cf-deploy.mjs`.
- **Gói Miễn phí luyện 20 câu Dễ/ngày** (người dùng chốt 02/12): trước đây luyện tập không giới hạn mọi độ khó nên gói trả phí kém hấp dẫn. Luyện lại câu sai không tính (chỉ ôn câu đã gặp); lộ trình ở môn chưa mở mỗi nhiệm vụ làm một lần để không thành đường vòng.
- **Ngưu AI Bố Đời "cay nhưng sạch"**: học viên có thể chưa đủ 18 tuổi, ảnh chụp màn hình lan ra ảnh hưởng thương hiệu và hồ sơ Bộ Công Thương, ô xác nhận đã cam kết "không chửi tục". Đã từ chối yêu cầu dùng "đèo mẹ" và các biến thể. Xưng tao – mày theo đúng yêu cầu người dùng.
- **Route thay cho Server Action cho AI và giọng đọc**: Server Action chạy lần lượt từng cái trên một trang và không trả luồng, nên giọng đọc 10–30 giây chặn câu hỏi kế tiếp.
- **Giọng mặc định Neural2 (Nhanh), Gemini (Diễn) là tùy chọn**: Gemini-TTS diễn cảm nhưng mất 8–16 giây mỗi đoạn (tốc độ của Gemini, không phải hạn mức); giọng nhanh đọc liền mạch. Một câu trả lời chỉ một giọng (người dùng phàn nàn khi nghe hai giọng). Lời dặn Gemini phải bằng tiếng Anh, ngắn ("Say the following…"): dặn bằng tiếng Việt thì Gemini đọc luôn lời dặn.
- **Bố Đời luôn dùng model chính (Sonnet)**: thử Haiku cho nhanh thì mất độ xéo xắt (người dùng nhận xét); Haiku chỉ dùng cho màn hình gọi ở chế độ Nghiêm túc. Bỏ nhấn nhá SSML cho Neural2 vì ngữ điệu nghe lạ.
- **Không dùng giọng có sẵn của trình duyệt làm chính**: Chrome trên Windows của người dùng không có giọng tiếng Việt.
- **Giao diện lộ trình**: người dùng thích bản đồ hành trình (cả trang chủ); không gộp lộ trình vào Tổng quan.
