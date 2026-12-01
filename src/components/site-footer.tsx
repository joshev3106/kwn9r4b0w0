import Image from "next/image";
import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="shell">
        <div className="footer-grid">
          <div className="footer-brand-col">
            <Link href="/" className="brand footer-brand">
              <span className="brandmark" aria-hidden="true">
                <Image src="/images/detect-in-mark.svg" alt="" width={20} height={20} unoptimized />
              </span>
              <span className="brand-name">Detect-In</span>
            </Link>
            <p className="footer-desc">
              Platform inisiatif masyarakat (civic-tech) untuk memeriksa klaim publik, memerangi disinformasi,
              dan menyediakan referensi berbasis bukti nyata.
            </p>
          </div>

          <div className="footer-col">
            <h2 className="footer-heading">Navigasi</h2>
            <ul>
              <li><Link href="/check">Periksa Klaim</Link></li>
              <li><Link href="/reports">Laporan Publik</Link></li>
              <li><Link href="/#cara-kerja">Cara Kerja</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h2 className="footer-heading">Informasi</h2>
            <ul>
              <li><Link href="/check#panduan">Panduan Pemeriksaan</Link></li>
              <li><Link href="/reports">Direktori Bukti</Link></li>
              <li><Link href="/admin/login">Admin Login</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2026 Detect-In · Inisiatif independen untuk integritas informasi.</p>
          <p>Hindari mengirim data pribadi. Laporan publik memerlukan tinjauan admin.</p>
        </div>
      </div>
    </footer>
  );
}
