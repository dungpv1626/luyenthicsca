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
- **Mutations are Server Actions** in `src/app/*-actions.ts` (`actions.ts`, `exam-actions.ts`, `order-actions.ts`, `plan-actions.ts`, `tutor-actions.ts`, …) and `src/app/admin/*actions.ts`. The only API route is the payment webhook `src/app/api/payment/webhook/route.ts`.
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

## Trạng thái dự án (cập nhật 01/12/2026)

Nhánh làm việc và triển khai: `claude/serene-turing-cvhqs0` (cũng là nhánh chính). Commit đã triển khai gần nhất: `ad4f26e`.

### Đã hoàn thành và đang chạy trên luyenthicsca.edu.vn
- **Tách nhân viên khỏi giao diện học viên:** nhân viên đăng nhập vào thẳng `/admin`; trang cá nhân học viên dùng `requireStudent` (`src/lib/auth.ts`); đổi mật khẩu nhân viên ở `/admin/doi-mat-khau`.
- **Giáo viên chỉ làm việc với môn được gán** (`profiles.review_subjects`, `subjectScope`/`inScope` trong `src/lib/reviewer.ts`), kiểm tra ở cả giao diện lẫn server action.
- **Quy trình duyệt theo rủi ro** (`/admin/review`): tab Chờ duyệt · Kiểm tra mẫu lô (`src/lib/batch-sample.ts`: mẫu ngẫu nhiên cố định theo lô × môn, 10%, tối thiểu 5, tối đa 20) · Báo lỗi từ học viên (`openReports`). Khi duyệt, giáo viên chọn lại được đáp án đúng (phím 1–4).
- **Khuôn câu hỏi:** nhóm theo chuyên đề; trang biến thể `/admin/templates/[key]` có tab “Cần soi” (`src/lib/template-variants.ts`), gỡ/đưa lại từng biến thể, nút “Sửa câu này”.
- **Trang sửa câu hỏi** (`src/components/admin/QuestionEditor.tsx`): xem trước KaTeX, tab 3 ngôn ngữ, thanh chèn công thức, báo lỗi LaTeX (`src/lib/formula.ts`), lưu xong quay về trang trước (`?back=`).
- **Gói theo BRD v1.1 (đổi 01/12/2026, code xong, CHƯA triển khai, cần migration 0021):** FREE, Basic 1/2/3 môn tự chọn trong 4 môn (gồm Tiếng Trung), Premium, VIP 6/12 tháng; bán giá khai trương; thời hạn theo ngày, cộng nối khi gia hạn; chặn mua gói thấp hơn. Chính sách 03/05/06 (web + Word) và phiếu `Phieu_thong_tin_Mau_01_luyenthicsca.edu.vn_v5.docx` đã cập nhật. Thay cho gói Mức 1–5 cũ (39k/290k/690k/1,99tr).
- **Hồ sơ Bộ Công Thương:** 9 trang chính sách (`src/content/policies.ts`, nguồn Word ở `Chinh_sach_rieng/`), thông tin doanh nghiệp ở chân trang (`src/lib/company.ts`), ô đồng ý điều khoản khi đăng ký, phiếu `Phieu_thong_tin_Mau_01_luyenthicsca.edu.vn_v4.docx`.
- **Thanh toán:** VietQR về MBBANK 535 368 368 (CÔNG TY TNHH NOVAPATH GLOBAL), có thông tin chuyển khoản bằng chữ.
- **Dữ liệu:** migration 0018 và 0019 đã chạy trên DB thật; 88 đề trả phí đã công bố; 7 tài khoản nhân viên và 5 tài khoản học viên thử nghiệm (đơn `TEST-…`, 0đ). Danh sách tài khoản nằm ngoài repo (`Documents/Danh-sach-tai-khoan-luyenthicsca.xlsx`), không ghi mật khẩu vào repo.
- **Tài liệu:** sổ tay giáo viên (artifact claude.ai + `Documents/So-tay-giao-vien-duyet.pdf`).

### Góp ý sửa khuôn bằng AI: code đủ 3 phần, CHƯA commit/triển khai, chưa chạy thật
Luồng: giáo viên góp ý → GitHub Actions (`.github/workflows/template-feedback.yml`) cho Claude sửa khuôn → giáo viên xem câu mẫu trước/sau → **Áp dụng** hoặc **Chưa ổn** (AI sửa tiếp) → quản trị cấp cao có **Hoàn tác**. Chi tiết trong README, mục “Góp ý sửa khuôn bằng AI”.
- **Phần 1 (giao diện + dữ liệu):** bảng `template_feedback` (migration 0019, đã chạy), `src/lib/template-feedback.ts` (trạng thái, có test), `src/app/admin/feedback-actions.ts`, `src/components/admin/TemplateFeedbackPanel.tsx`, `/admin/gop-y-khuon`, `src/lib/feedback-dispatch.ts` (`repository_dispatch`), `GITHUB_REPO` trong `wrangler.jsonc`.
- **Phần 2 (`scripts/feedback/draft.mjs`):** Claude `claude-opus-5-5` (effort high, structured output, fallbacks "default") trả về khối mới; `checkBlock` + test khuôn + `tsc`, tối đa 3 lần; lưu tóm tắt, câu trước/sau cùng hạt giống, số câu ảnh hưởng vào `proposal`. Không tạo nhánh git: khối mới và khối gốc nằm trong `proposal`.
- **Phần 3 (`scripts/feedback/apply.mjs`):** xử lý mọi góp ý `approved` và `reverting`: thay khối, kiểm tra, commit + push lên nhánh chính, cập nhật biến thể tại chỗ, `template_reviews` về approved, `npm run cf:deploy`. **Migration `0020_template_feedback_undo.sql` (trạng thái `reverting`/`reverted`) CHƯA chạy trên DB thật**; chưa chạy thì nút Hoàn tác báo lỗi, phần còn lại vẫn dùng được.
- Logic thuần ở `src/lib/template-patch.ts` (+ test): `findBlock`/`replaceBlock`, `checkBlock`/`codeOnly` (chặn `process`, `import`, `fetch`, `eval`, `constructor`… ngoài chuỗi), `packVariant` (giống `generate-from-templates.mjs`), `planRegen`. Thử cục bộ: `node scripts/feedback/smoke.local.mjs`.

### Bước tiếp theo
0. Gói BRD đã triển khai (commit 675b3b4, migration 0021 đã chạy). Thanh toán P0 (đơn hết hạn 30 phút, Needs Review, lưu webhook + chống trùng mã giao dịch, đối soát tay, lịch sử đơn) code xong, cần migration `0022_payment_reconcile.sql` TRƯỚC khi triển khai. Sau đó tạo lại tài khoản học viên thử theo 7 gói và cập nhật file Excel tài khoản. Thanh toán P0 đã triển khai (commit 7b3db48, migration 0022 đã chạy). Nâng cấp có quy đổi (BRD 10.3) đã triển khai (commit ada882b, migration 0023 đã chạy). Hỗ trợ VIP `/vip-support` + `/admin/vip` đã triển khai (migration 0024 đã chạy). Còn lại của BRD P0/P1: giới hạn suất giá khai trương, mã giảm giá, nhắc hạn, hạn mức AI theo tháng, đính kèm tài liệu VIP (kho riêng), giới hạn thiết bị, dashboard doanh thu.
1. Secrets đã đủ (người dùng xác nhận 01/12/2026). Chạy migration 0020 trên DB thật (khi người dùng đồng ý).
2. Commit + push (workflow chỉ chạy được khi file `.github/workflows/template-feedback.yml` đã lên GitHub) + `npm run cf:deploy` (chờ người dùng đồng ý).
3. Chạy thử đầu cuối với một góp ý nhỏ trên một khuôn: xem log tab Actions, kiểm tra câu mẫu trước/sau, số câu ảnh hưởng (nếu “giữ nguyên vì sửa tay” gần bằng tổng số câu thì `packVariant` lệch với dữ liệu cũ, cần xem lại), rồi thử Áp dụng và Hoàn tác.
4. Xem 41 lỗi Worker trên Cloudflare (Observability) mà người dùng thấy trên dashboard.
5. Việc vận hành của người dùng: SePay phải theo dõi tài khoản MB 535 368 368; giáo viên làm “Kiểm tra mẫu lô”; hỏi pháp lý về chữ “tư vấn du học” và đoạn chuyển dữ liệu ra nước ngoài (Supabase ở Pháp, Claude/Anthropic ở Mỹ) trước khi nộp hồ sơ Bộ Công Thương; chỉ gắn biểu tượng “Đã thông báo Bộ Công Thương” sau khi được cấp link online.gov.vn.

### Quyết định quan trọng và lý do
- **Không bắt giáo viên duyệt từng câu** (≈6.600 câu tự công bố ≈ 110 giờ): duyệt khuôn (một khuôn = hàng trăm câu), kiểm tra mẫu ngẫu nhiên theo lô, và xử lý báo lỗi. Mẫu cố định theo băm (FNV-1a + trộn MurmurHash3) để không cần bảng lưu và mọi giáo viên cùng môn thấy cùng mẫu.
- **Đổi bảng giá sang BRD v1.1 (người dùng chọn 01/12/2026)** dù đã khai giá Mức 1–5 với Bộ Công Thương: phải nộp lại phiếu Mẫu 01 v5 / cập nhật hồ sơ. Đã chốt: Tiếng Trung là một môn Basic; bán giá khai trương ngay (chưa giới hạn suất, chưa có ngày kết thúc); bán VIP ngay, tư vấn đặt qua Zalo đến khi có /vip-support.
- **Giá, thời hạn gói và tài khoản ngân hàng theo đúng văn bản đã khai với Bộ Công Thương**; test `policies.test.ts` chặn lệch. Quyền lợi từng gói (`tier`) không nằm trong chính sách nên chỉnh được mà không phải khai lại.
- **Không bán đề lẻ; quyền suy ra từ đơn đã thanh toán**, không có bảng đăng ký riêng. Đơn thử nghiệm ghi 0đ để không làm sai doanh thu.
- **AI không tự đưa code lên website**: khuôn là code đóng gói vào Worker, một lỗi công thức làm sai cả trăm câu, và nội dung góp ý là dữ liệu do người gõ (rủi ro chèn lệnh). Vì vậy AI chỉ soạn bản sửa trên nhánh riêng, phải qua test, và giáo viên đúng môn bấm Áp dụng; mọi lần áp dụng có nhật ký và hoàn tác.
- **Áp dụng bản sửa khuôn = cập nhật biến thể tại chỗ, cùng hạt giống** (thay vì gỡ câu cũ và tạo câu mới như kế hoạch ban đầu): thứ tự đáp án chỉ phụ thuộc hạt giống nên đáp án đúng giữ nguyên chữ cái, các đề đã ghép (`test_questions`) và bài làm cũ không bị hỏng; câu giáo viên đã sửa tay (nội dung khác bản máy sinh) giữ nguyên; hoàn tác chính xác vì sinh lại được bản cũ.
- **Mã AI viết chạy trong tiến trình con không có khóa** (`safeEnv` trong `scripts/feedback/lib.mjs`, checkout `persist-credentials: false`) và phải qua `checkBlock` trước khi chạy, vì repo công khai và nội dung góp ý là dữ liệu do người gõ. Job soạn chỉ có quyền đọc repo; chỉ job áp dụng (sau khi giáo viên đồng ý) mới được đẩy mã.
- **Job áp dụng xử lý cả hàng chờ trong một lần chạy** (concurrency `template-feedback-apply`): GitHub hủy lần chạy đang xếp hàng khi có lần mới, nên mỗi lần chạy phải tự làm hết việc tồn. Job này đẩy commit lên nhánh chính, nên trên máy cần `git pull` trước khi commit.
- **Đăng nhập vào trang thật bằng mật khẩu do người dùng tự làm**; trợ lý không nhập mật khẩu trên trang production. Các thay đổi dữ liệu/schema trên DB thật chỉ làm khi người dùng yêu cầu rõ, trong một giao dịch, có kiểm tra trước.
