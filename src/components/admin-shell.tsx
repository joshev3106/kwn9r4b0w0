import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { AdminLogoutButton } from "./admin-login-form";
import { ArrowUpRightIcon, FileStackIcon, InboxIcon, PlusIcon } from "./icons";

export function AdminShell({
  userEmail,
  activeNav,
  children,
}: {
  userEmail: string;
  activeNav: "queue" | "new" | "detail";
  children: ReactNode;
}) {
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Menu admin">
        <div>
          <Link href="/admin" className="admin-sidebar-brand">
            <span className="brandmark" aria-hidden="true">
              <Image src="/images/detect-in-mark.svg" alt="" width={22} height={22} unoptimized />
            </span>
            <span>Detect-In Admin</span>
          </Link>

          <nav className="admin-sidebar-nav" aria-label="Navigasi admin">
            <Link
              href="/admin"
              className={`admin-nav-item${activeNav === "queue" || activeNav === "detail" ? " is-active" : ""}`}
            >
              <InboxIcon size={17} />
              Antrean Tinjauan
            </Link>
            <Link
              href="/admin/new"
              className={`admin-nav-item${activeNav === "new" ? " is-active" : ""}`}
            >
              <PlusIcon size={17} />
              Buat draft
            </Link>
            <Link href="/reports" className="admin-nav-item">
              <FileStackIcon size={17} />
              Laporan Publik
              <ArrowUpRightIcon size={14} style={{ marginLeft: "auto" }} />
            </Link>
            <Link href="/" className="admin-nav-item">
              Beranda Publik
              <ArrowUpRightIcon size={14} style={{ marginLeft: "auto" }} />
            </Link>
          </nav>
        </div>

        <div className="admin-user-card">
          <div>
            <div className="admin-user-email">{userEmail}</div>
            <div className="admin-user-role">Editor Redaksi</div>
          </div>
          <AdminLogoutButton className="button admin-logout-btn" />
        </div>
      </aside>

      <div className="admin-content">{children}</div>
    </div>
  );
}
