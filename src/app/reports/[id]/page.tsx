import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckCircleIcon, ExternalLinkIcon, ShieldCheckIcon } from "@/components/icons";
import {
  reportCategory,
  ReportDate,
  ReportsUnavailable,
  VerdictBadge,
  type PublicReportDetail,
  type PublicReportSummary,
} from "@/components/public-reports";
import { ReportActions } from "@/components/report-actions";
import { loadPublicReport, loadPublicReports } from "@/lib/reports/public-server";
import { validId } from "@/lib/reports/validation.mjs";

export const dynamic = "force-dynamic";

export default async function ReportDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validId(id)) notFound();

  let report: PublicReportDetail | null;
  try {
    report = await loadPublicReport(id);
  } catch {
    return (
      <section className="section shell narrow">
        <Link className="text-link" href="/reports">
          <ArrowLeftIcon size={15} /> Kembali ke Laporan
        </Link>
        <ReportsUnavailable href={`/reports/${id}`} />
      </section>
    );
  }
  if (!report) notFound();

  let related: PublicReportSummary[] = [];
  try {
    const relatedRes = await loadPublicReports({ q: "", category: report.category, verdict: "", page: 1 });
    related = (relatedRes.reports as PublicReportSummary[]).filter(item => item.id !== report.id).slice(0, 3);
  } catch {
    related = [];
  }

  const shortId = report.id.slice(0, 8).toUpperCase();

  return (
    <article className="section shell">
      <div className="detail-topbar">
        <nav className="report-breadcrumb" aria-label="Jejak halaman">
          <Link href="/reports">Laporan</Link>
          <span aria-hidden="true">›</span>
          <Link href={`/reports?category=${report.category}`}>{reportCategory(report.category)}</Link>
          <span aria-hidden="true">›</span>
          <span className="crumb-current">{shortId}</span>
        </nav>

        <Link className="text-link" href="/reports">
          <ArrowLeftIcon size={15} /> Kembali ke Laporan
        </Link>
      </div>

      <p className="eyebrow" style={{ marginBottom: 6 }}>Detail Laporan</p>
      <p className="lead" style={{ marginBottom: 24 }}>
        Baca secara teliti dan saksama agar tidak menimbulkan misinformasi.
      </p>

      <div className="report-detail-grid">
        <div className="report-detail-main">
          <section className="card detail-card">
            <div className="detail-card-top">
              <VerdictBadge value={report.verdict} />
              <span className="status-pill is-published">
                <CheckCircleIcon size={14} /> Dipublikasikan
              </span>
            </div>

            <h1 className="report-claim">{report.claim}</h1>
            <p className="detail-meta-inline">
              Dipublikasikan: <ReportDate value={report.publishedAt} /> · Ditinjau oleh: Tim Redaksi{" "}
              <strong>Detect-In</strong>
            </p>

            <div className="detail-summary-box">
              <h2>Ringkasan Laporan</h2>
              <p className="report-prose" style={{ marginBottom: 0 }}>
                {report.summary}
              </p>
            </div>
          </section>

          <section className="card detail-card">
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Rincian Analisis Redaksi</h2>
            <div className="claim-highlight-box">
              <span className="claim-highlight-label">Klaim Publik:</span>
              <p>“{report.claim}”</p>
            </div>
            <p className="report-prose" style={{ marginBottom: 0 }}>
              {report.reason}
            </p>
          </section>

          <section className="card detail-card" aria-labelledby="sources-heading">
            <h2 id="sources-heading" style={{ fontSize: "1.2rem", margin: "0 0 6px" }}>
              Daftar Sumber &amp; Referensi Bukti
            </h2>
            <p className="hint" style={{ marginTop: 0 }}>
              Baca sumber beserta tanggal dan konteksnya. Metadata ulasan menunjukkan referensi yang ditemukan, bukan
              bukti kecocokan klaim secara otomatis.
            </p>

            {report.sources.length ? (
              <ol className="report-sources">
                {report.sources.map(source => (
                  <li className="source-item-card" key={source.id}>
                    <div className="source-item-head">
                      <div style={{ minWidth: 0 }}>
                        <h3 className="source-item-title">{source.title}</h3>
                        <p className="source-item-meta">
                          {source.publisher || (source.url ? new URL(source.url).hostname : "Sumber tidak diketahui")}{" "}
                          · Tanggal terbit: <ReportDate value={source.publishedAt} />
                          {source.reviewedAt && (
                            <>
                              {" "}
                              · Diulas: <ReportDate value={source.reviewedAt} />
                            </>
                          )}
                        </p>
                      </div>
                      {source.url && (
                        <a
                          className="button mint-btn"
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Kunjungi Sumber <ExternalLinkIcon size={14} />
                        </a>
                      )}
                    </div>
                    {source.excerpt && <blockquote className="source-excerpt">{source.excerpt}</blockquote>}
                    {source.kind === "claim_review_metadata" && (
                      <p className="hint">Kandidat metadata ClaimReview; isi artikel tidak diambil otomatis.</p>
                    )}
                    {source.kind === "web_source_content" && (
                      <p className="hint">
                        {source.excerpt
                          ? "Kutipan dicocokkan dengan teks sumber yang tersedia saat pemeriksaan."
                          : "Teks sumber dibaca saat pemeriksaan; belum ada kutipan yang dipilih model."}{" "}
                        Kecocokan konteks tetap ditinjau admin.
                      </p>
                    )}
                    {source.kind === "web_search_metadata" && (
                      <p className="hint">Tautan hasil pencarian; isi sumber belum berhasil dibaca.</p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="notice">
                Referensi belum tersedia pada laporan ini. Jangan menyimpulkan klaim benar hanya dari status
                publikasi.
              </p>
            )}
          </section>

          <aside className="methodology-banner">
            <ShieldCheckIcon size={22} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <h2>Tentang Hasil &amp; Metodologi Verifikasi Detect-In</h2>
              <p>
                Laporan ini disusun melalui verifikasi silang dokumen sumber tepercaya dan peninjauan langsung oleh tim
                redaksi. Analisis AI hanya digunakan sebagai alat bantu awal. “Belum dapat diverifikasi” berarti bukti
                belum memadai; bukan pernyataan bahwa klaim benar atau salah.
              </p>
            </div>
          </aside>
        </div>

        <aside className="report-detail-aside-col">
          <div className="card detail-card">
            <h2 style={{ fontSize: "1.1rem", margin: "0 0 4px" }}>Informasi Laporan</h2>
            <dl className="report-metadata">
              <div>
                <dt>ID Laporan</dt>
                <dd>{shortId}</dd>
              </div>
              <div>
                <dt>Kategori</dt>
                <dd>{reportCategory(report.category)}</dd>
              </div>
              <div>
                <dt>Status Editorial</dt>
                <dd>Dipublikasikan</dd>
              </div>
              <div>
                <dt>Tanggal Verifikasi</dt>
                <dd>
                  <ReportDate value={report.publishedAt} />
                </dd>
              </div>
              <div>
                <dt>Diperbarui</dt>
                <dd>
                  <ReportDate value={report.updatedAt} />
                </dd>
              </div>
              <div>
                <dt>Peninjau Redaksi</dt>
                <dd>Tim Redaksi Detect-In</dd>
              </div>
            </dl>
            <ReportActions claim={report.claim} />
          </div>

          {related.length > 0 && (
            <div className="card detail-card">
              <h2 style={{ fontSize: "1.05rem", margin: 0 }}>Laporan Terkait</h2>
              <div className="related-list">
                {related.map(item => (
                  <Link key={item.id} href={`/reports/${item.id}`} className="related-item">
                    <VerdictBadge value={item.verdict} />
                    <p>{item.claim}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </article>
  );
}
