import { adminDb } from "@/lib/supabase/admin";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/NavLinks";
import { TutorDock } from "@/components/TutorDock";
import { getMe, isStaff } from "@/lib/auth";
import { getAccess } from "@/lib/entitlement";
import { daysLeft, hasPaidAccess, planDef } from "@/lib/plans";
import { headers } from "next/headers";
import { ChromeSync } from "@/components/ChromeSync";
import { AttributionTracker } from "@/components/AttributionTracker";
import Script from "next/script";
import { Be_Vietnam_Pro } from "next/font/google";

const beVietnam = Be_Vietnam_Pro({ subsets: ["vietnamese", "latin"], weight: ["400", "500", "600", "700", "800", "900"], display: "swap", variable: "--font-be-vietnam" });

// Mã công khai, đặt trong .env.local (xem .env.example); không có mã thì không gắn gì.
const CF_BEACON = process.env.NEXT_PUBLIC_CF_BEACON_TOKEN;
const GSC = process.env.NEXT_PUBLIC_GSC_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "CSCA Việt Nam – Luyện thi CSCA | Luyenthicsca", template: "%s · CSCA Việt Nam" },
  description: "Thi thử CSCA miễn phí, AI phân tích điểm mạnh/yếu, luyện tập theo chủ đề.",
  openGraph: { title: "CSCA Việt Nam – Luyện thi CSCA", description: "Thi thử CSCA miễn phí, AI phân tích điểm mạnh/yếu, luyện tập theo chủ đề.", images: [{ url: "/og.png", width: 1200, height: 630 }], locale: "vi_VN", type: "website" },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  ...(GSC ? { verification: { google: GSC } } : {}),
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  // Gói của học viên để hiện ở menu tài khoản (nhân viên không có gói)
  const acc = me && !isStaff(me.role) ? await getAccess(me.id) : null;
  // ảnh đại diện đọc riêng, chịu được khi chưa chạy migration 0026 (cột chưa có thì data = null)
  const avatar = me ? ((await adminDb().from("profiles").select("avatar_url").eq("id", me.id).maybeSingle()).data as { avatar_url?: string | null } | null)?.avatar_url ?? null : null;
  const plan = acc ? { label: planDef(acc.plan).name, days: acc.endsAt ? daysLeft(acc.endsAt) : null, paid: hasPaidAccess(acc) } : null;
  const isAdmin = ((await headers()).get("x-pathname") ?? "").startsWith("/admin");
  return (
    <html lang="vi" suppressHydrationWarning data-admin={isAdmin ? "1" : undefined} className={beVietnam.variable}>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){}` }} /></head>
      <body className="flex min-h-screen flex-col">
        <ChromeSync />
        <AttributionTracker />
        {CF_BEACON && <Script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: CF_BEACON })} strategy="afterInteractive" />}
        <div data-chrome><Header me={me} plan={plan} avatar={avatar} /></div>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 pb-24 lg:pb-8">{children}</main>
        <div data-chrome><Footer /></div>
        <div data-chrome><BottomNav /></div>
        {!(me && isStaff(me.role)) && <div data-chrome><TutorDock signedIn={!!me} /></div>}
      </body>
    </html>
  );
}
