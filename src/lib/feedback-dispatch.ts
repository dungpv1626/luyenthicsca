// Gọi việc chạy nền trên GitHub Actions cho góp ý sửa khuôn (phần 2: AI soạn bản sửa; phần 3: áp dụng).
// Chưa cấu hình (thiếu GITHUB_DISPATCH_TOKEN / GITHUB_REPO) thì không làm gì: góp ý vẫn được lưu và chờ ở trạng thái hiện tại.

export type DispatchKind = "draft" | "apply";

/** Gửi sự kiện repository_dispatch tới GitHub. Trả về true nếu GitHub nhận; lỗi không làm hỏng thao tác của giáo viên. */
export async function dispatchFeedbackJob(kind: DispatchKind, feedbackId: string): Promise<boolean> {
  const token = process.env.GITHUB_DISPATCH_TOKEN, repo = process.env.GITHUB_REPO;
  if (!token || !repo) return false;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "luyenthicsca-template-feedback" },
      body: JSON.stringify({ event_type: kind === "draft" ? "template-feedback-draft" : "template-feedback-apply", client_payload: { feedback_id: feedbackId } }),
    });
    return r.ok;
  } catch {
    return false;
  }
}
