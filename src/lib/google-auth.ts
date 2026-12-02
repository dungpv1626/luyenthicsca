/**
 * Đăng nhập Google Cloud bằng service account (secret GOOGLE_SA_JSON = nội dung tệp khóa JSON) để lấy access token,
 * dùng cho Gemini-TTS (Cloud Text-to-Speech với model Gemini cần OAuth, không nhận API key thường).
 * Ký JWT RS256 bằng WebCrypto (chạy được trong Cloudflare Worker), đổi lấy token ở oauth2.googleapis.com; token nhớ tới gần hết hạn.
 */
type SA = { client_email: string; private_key: string; project_id: string; token_uri?: string };

let cached: { token: string; exp: number } | null = null;

export function serviceAccount(): SA | null {
  const raw = (process.env.GOOGLE_SA_JSON ?? "").trim();
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as SA;
    return sa.client_email && sa.private_key && sa.project_id ? sa : null;
  } catch {
    return null;
  }
}

const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function signingKey(pem: string): Promise<CryptoKey> {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

/** Access token phạm vi cloud-platform của service account; null nếu chưa cấu hình. */
export async function googleAccessToken(): Promise<{ token: string; project: string } | null> {
  const sa = serviceAccount();
  if (!sa) return null;
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return { token: cached.token, project: sa.project_id };
  const aud = sa.token_uri ?? "https://oauth2.googleapis.com/token";
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/cloud-platform", aud, iat: now, exp: now + 3600,
  }))}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(sa.private_key), new TextEncoder().encode(unsigned));
  const res = await fetch(aud, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error(`Google OAuth ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: access_token, exp: now + (expires_in || 3600) };
  return { token: access_token, project: sa.project_id };
}
