import Link from "next/link";
import { categories } from "@/lib/reports/validation.mjs";
import { loadPublicReports, loadPublicStats } from "@/lib/reports/public-server";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from "./icons";
import { VerdictBadge } from "./verdict-badge";

export { VerdictBadge } from "./verdict-badge";

export type PublicReportSummary = {
  id: string;
  claim: string;
  category: string;
  verdict: string;
  reviewStatus: string;
  summary: string;
  publishedAt: string;
  updatedAt: string;
};

export type PublicReportSource = {
  id: string;
  url: string | null;
  title: string;
  publisher: string | null;
  excerpt: string | null;
  publishedAt: string | null;
  reviewedAt: string | null;
  collectedAt: string;
  kind: string;
  matchedClaim: string | null;
};

export type PublicReportDetail = PublicReportSummary & {
  reason: string;
  sources: PublicReportSource[];
};

export const reportCategory = (value: string) =>
  categories[value as keyof typeof categories] || "Kategori tidak tersedia";

export function ReportDate({ value }: { value: string | null }) {
  if (!value || !Number.isFinite(Date.parse(value))) return <span>Tidak tersedia</span>;
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }).format(new Date(value))}
    </time>
  );
}

export function PublicReportRows({
  reports,
  compact = false,
}: {
  reports: PublicReportSummary[];
  compact?: boolean;
}) {
  return (
    <div className="reports-table-card">
      <div className={`reports-table-head${compact ? " is-compact" : ""}`} aria-hidden="true">
        <span>{compact ? "Status" : "Status Verifikasi"}</span>
        <span>{compact ? "Klaim / Judul Laporan" : "Klaim untuk Diverifikasi"}</span>
        <span>Kategori</span>
        <span>{compact ? "Tanggal" : "Diterbitkan"}</span>
        <span style={{ textAlign: "right" }}>{compact ? "Aksi" : "Baca Laporan"}</span>
      </div>
      <div>
        {reports.map(report => (
          <article className={`reports-table-row${compact ? " is-compact" : ""}`} key={report.id}>
            <div>
              <VerdictBadge value={report.verdict} />
            </div>
            <div className="report-row-claim">
              <Link className="report-title-link" prefetch={false} href={`/reports/${report.id}`}>
                {report.claim}
              </Link>
              {report.summary && <p className="report-row-summary">{report.summary}</p>}
            </div>
            <div className="report-cell-category">{reportCategory(report.category)}</div>
            <div className="report-cell-date">
              <ReportDate value={report.publishedAt} />
            </div>
            <div className="report-cell-action">
              {compact ? (
                <Link
                  className="icon-square-link"
                  prefetch={false}
                  href={`/reports/${report.id}`}
                  aria-label={`Baca laporan: ${report.claim}`}
                >
                  <ArrowUpRightIcon size={16} />
                </Link>
              ) : (
                <Link className="button mint-btn" prefetch={false} href={`/reports/${report.id}`}>
                  Baca Detail <ArrowRightIcon size={15} />
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function ReportsUnavailable({ href = "/reports" }: { href?: string }) {
  return (
    <div className="card empty-state" role="alert">
      <h2>Laporan belum dapat dimuat</h2>
      <p>Koneksi ke layanan laporan belum tersedia. Silakan coba lagi nanti.</p>
      <a className="button subtle" href={href}>
        Coba lagi
      </a>
    </div>
  );
}

export function ReportsLoading() {
  return (
    <div className="card empty-state" role="status" aria-busy="true">
      <p>Memuat laporan yang sudah ditinjau admin…</p>
    </div>
  );
}

export async function PublicStatsStrip() {
  const stats = await loadPublicStats();
  const format = (value: number | undefined) =>
    typeof value === "number" ? value.toLocaleString("id-ID") : "—";

  return (
    <div className="stats-strip" aria-label="Ringkasan laporan terpublikasi">
      <div className="stat-card">
        <span className="stat-icon is-valid">
          <ShieldCheckIcon size={18} />
        </span>
        <div>
          <strong className="stat-value">{format(stats?.valid)}</strong>
          <span className="stat-label">Klaim Terverifikasi</span>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon is-hoax">
          <XCircleIcon size={18} />
        </span>
        <div>
          <strong className="stat-value">{format(stats?.hoax)}</strong>
          <span className="stat-label">Hoaks Terdeteksi</span>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon is-unverified">
          <AlertCircleIcon size={18} />
        </span>
        <div>
          <strong className="stat-value">{format(stats?.unverified)}</strong>
          <span className="stat-label">Belum Diverifikasi</span>
        </div>
      </div>
    </div>
  );
}

export async function RecentReports() {
  let result;
  try {
    result = await loadPublicReports({ q: "", category: "", verdict: "", page: 1 });
  } catch {
    return <ReportsUnavailable href="/" />;
  }
  return result.reports.length ? (
    <PublicReportRows reports={result.reports.slice(0, 3)} compact />
  ) : (
    <div className="card empty-state">
      <div className="empty-icon-circle">
        <CheckCircleIcon size={22} />
      </div>
      <h3>Belum ada laporan yang dipublikasikan.</h3>
      <p>Laporan akan muncul setelah ditinjau dan dipublikasikan admin.</p>
    </div>
  );
}
