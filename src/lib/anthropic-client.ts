import Anthropic from "@anthropic-ai/sdk";

/**
 * Khóa Anthropic đã làm sạch: bỏ khoảng trắng, xuống dòng, ngoặc kép và tiền tố "ANTHROPIC_API_KEY=" thường bị dán nhầm
 * khi đặt bằng `npx wrangler secret put ANTHROPIC_API_KEY`.
 */
export function anthropicKey(): string {
  let k = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  k = k.replace(/^ANTHROPIC_API_KEY\s*=\s*/i, "").replace(/^["']|["']$/g, "").replace(/\s+/g, "");
  return k;
}

/** Mô tả không bí mật của khóa để chẩn đoán lỗi 401 trong nhật ký Worker: chỉ phần đầu loại khóa và độ dài. */
export function keyHint(): string {
  const raw = process.env.ANTHROPIC_API_KEY ?? "", k = anthropicKey();
  const kind = k.startsWith("sk-ant-api") ? k.slice(0, 12) : k.startsWith("sk-ant-") ? k.slice(0, 10) + " (không phải khóa API)" : "không bắt đầu bằng sk-ant-";
  return `${kind}… dài ${k.length}${raw.length !== k.length ? ` (đã bỏ ${raw.length - k.length} ký tự thừa)` : ""}`;
}

/** Giới hạn thời gian và số lần thử lại: Claude quá tải thì báo lỗi sau ~40 giây thay vì để học viên chờ mãi (SDK mặc định chờ tới 10 phút, thử lại 2 lần). */
export const anthropic = () => new Anthropic({ apiKey: anthropicKey(), timeout: 40_000, maxRetries: 1 });
