import Link from "next/link";
import { signOut } from "@/app/actions";
import { isStaff, type Me } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { AccountMenu } from "./AccountMenu";
import { Logo } from "./Logo";
import { HeaderShell } from "./HeaderShell";
import { DesktopNav, MobileMenu } from "./NavLinks";
import { ThemeToggle } from "./ThemeToggle";

export type PlanBadge = { label: string; days: number | null; paid: boolean } | null;

export function Header({ me, plan = null, avatar = null }: { me: Me | null; plan?: PlanBadge; avatar?: string | null }) {
  const staff = !!me && isStaff(me.role);
  const student = !!me && !staff;
  return (
    <HeaderShell>
      <div className="relative mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href={student ? "/dashboard" : "/"} className="mr-1 shrink-0" aria-label={student ? "Tổng quan" : "Trang chủ"}><Logo light /></Link>
        <DesktopNav student={student} />
        <div className="ml-auto flex items-center gap-2 text-sm lg:ml-0">
          {staff
            ? <Link href="/admin" className="btn-light !px-4">Trang quản trị</Link>
            : plan?.paid ? <Link href="/thi-thu" className="btn-light hidden !px-4 sm:inline-flex lg:hidden xl:inline-flex">Làm đề ngay</Link>
            : <Link href="/quick-test" className="btn-light hidden !px-4 sm:inline-flex lg:hidden xl:inline-flex">Thi thử miễn phí</Link>}
          {me ? (
            <AccountMenu name={me.full_name || me.email} roleLabel={staff ? ROLES[me.role] : null} plan={plan} avatar={avatar}>
              <form action={signOut}><button className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100">Đăng xuất</button></form>
            </AccountMenu>
          ) : (
            <Link href="/dang-nhap" className="whitespace-nowrap rounded-full border border-white/40 px-4 py-2 font-semibold text-white transition hover:bg-white/10">Đăng nhập</Link>
          )}
          <ThemeToggle onDark />
          <MobileMenu student={student} />
        </div>
      </div>
    </HeaderShell>
  );
}
