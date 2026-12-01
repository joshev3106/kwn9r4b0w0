"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="shell nav">
        <Link
          href="/"
          className="brand"
          aria-label="Detect-In, kembali ke beranda"
          onClick={() => setOpen(false)}
        >
          <span className="brandmark" aria-hidden="true">
            <Image src="/images/detect-in-mark.svg" alt="" width={22} height={22} unoptimized />
          </span>
          <span className="brand-name">Detect-In</span>
        </Link>

        <button
          className="menu-toggle button subtle"
          type="button"
          aria-controls="main-nav"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Tutup" : "Menu"}
        </button>

        <nav
          id="main-nav"
          aria-label="Navigasi utama"
          className={`nav-links${open ? " is-open" : ""}`}
        >
          <Link
            href="/check"
            aria-current={pathname === "/check" ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            Cek Berita
          </Link>
          <Link
            href="/reports"
            aria-current={pathname.startsWith("/reports") ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            Laporan
          </Link>
          <Link href="/#cara-kerja" onClick={() => setOpen(false)}>
            Cara Kerja
          </Link>
          <div className="nav-actions-mobile">
            <Link href="/admin/login" className="nav-login-link" onClick={() => setOpen(false)}>
              Masuk
            </Link>
            <Link href="/check" className="button primary nav-cta" onClick={() => setOpen(false)}>
              Periksa Sekarang
            </Link>
          </div>
        </nav>

        <div className="nav-actions">
          <Link href="/admin/login" className="nav-login-link">
            Masuk
          </Link>
          <Link href="/check" className="button primary nav-cta">
            Periksa Sekarang
          </Link>
        </div>
      </div>
    </header>
  );
}
