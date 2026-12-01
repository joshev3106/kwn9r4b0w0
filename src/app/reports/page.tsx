import Link from "next/link";
import { Suspense } from "react";
import { RefreshIcon, SearchIcon } from "@/components/icons";
import { PublicReportRows, ReportsLoading, ReportsUnavailable } from "@/components/public-reports";
import { parseReportFilters, reportsHref } from "@/lib/reports/public-repository.mjs";
import { loadPublicReports, type ReportFilters } from "@/lib/reports/public-server";
import { categories, verdicts } from "@/lib/reports/validation.mjs";

export const dynamic = "force-dynamic";

async function ReportResults({ filters }: { filters: ReportFilters }) {
  let result;
  try {
    result = await loadPublicReports(filters);
  } catch {
    /* Distinguish service errors from successful empty results. */
  }
  if (!result) return <ReportsUnavailable href={reportsHref(filters)} />;

  const filtered = Boolean(filters.q || filters.category || filters.verdict);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const start = result.reports.length ? (filters.page - 1) * result.pageSize + 1 : 0;
  const end = start ? start + result.reports.length - 1 : 0;
  const visiblePages = Array.from({ length: Math.min(3, totalPages) }, (_, idx) => {
    const basePage = Math.max(1, Math.min(filters.page - 1, totalPages - 2));
    return basePage + idx;
  }).filter(p => p <= totalPages);

  return (
    <>
      {result.reports.length ? (
        <>
          <PublicReportRows reports={result.reports} />
          <div className="reports-table-card" style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTop: 0 }}>
            <div className="table-footer-bar">
              <p className="hint" role="status" style={{ margin: 0 }}>
                Menampilkan {start}–{end} dari {result.total} laporan terpublikasi · Halaman {filters.page}
              </p>
              <nav className="report-pagination" aria-label="Halaman laporan">
                {filters.page > 1 && (
                  <Link className="page-pill" prefetch={false} href={reportsHref(filters, filters.page - 1)}>
                    Sebelumnya
                  </Link>
                )}
                {visiblePages.map(pageNum => (
                  <Link
                    key={pageNum}
                    className={`page-pill${pageNum === filters.page ? " is-active" : ""}`}
                    prefetch={false}
                    aria-current={pageNum === filters.page ? "page" : undefined}
                    href={reportsHref(filters, pageNum)}
                  >
                    {pageNum}
                  </Link>
                ))}
                {filters.page * result.pageSize < result.total && filters.page < 1000 && (
                  <Link className="page-pill" prefetch={false} href={reportsHref(filters, filters.page + 1)}>
                    Selanjutnya
                  </Link>
                )}
              </nav>
            </div>
          </div>
        </>
      ) : (
        <div className="card empty-state">
          <div className="empty-icon-circle">
            <SearchIcon size={22} />
          </div>
          <h2>
            {result.total > 0
              ? "Tidak ada laporan pada halaman ini"
              : filtered
                ? "Belum Ada Laporan yang Cocok"
                : "Belum ada laporan yang dipublikasikan"}
          </h2>
          <p>
            {result.total > 0
              ? "Kembali ke halaman pertama untuk melihat hasil."
              : filtered
                ? "Tidak ada laporan terpublikasi yang sesuai dengan kata kunci atau filter yang Anda pilih. Silakan sesuaikan pencarian Anda."
                : "Laporan akan muncul setelah ditinjau dan dipublikasikan admin."}
          </p>
          <Link
            className="button mint-btn"
            href={result.total > 0 ? reportsHref(filters, 1) : filtered ? "/reports" : "/check"}
          >
            <RefreshIcon size={15} />
            {result.total > 0 ? "Halaman pertama" : filtered ? "Hapus Semua Filter" : "Cek Berita"}
          </Link>
        </div>
      )}
    </>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, item));
    else if (value !== undefined) params.set(key, value);
  }
  const filters = parseReportFilters(params);
  if (!filters) {
    return (
      <section className="section shell narrow">
        <h1 className="page-title">Filter laporan tidak valid</h1>
        <p className="lead">
          Gunakan pencarian maksimal 150 karakter tanpa wildcard *, kategori dan hasil yang tersedia, serta nomor
          halaman 1–1000.
        </p>
        <Link className="button subtle" href="/reports">
          Hapus filter
        </Link>
      </section>
    );
  }

  const filtered = Boolean(filters.q || filters.category || filters.verdict);

  return (
    <section className="section shell">
      <h1 className="page-title">Direktori Laporan Publik</h1>
      <p className="lead">
        Telusuri seluruh laporan hasil verifikasi klaim berita yang telah ditinjau dan dipublikasikan secara
        transparan oleh redaksi <strong>Detect-In</strong>.
      </p>

      <form className="card report-filters" action="/reports" method="get">
        <div className="field">
          <label className="field-label sr-only" htmlFor="report-search">
            Cari klaim
          </label>
          <div className="input-with-icon">
            <span className="input-icon">
              <SearchIcon size={16} />
            </span>
            <input
              id="report-search"
              name="q"
              type="search"
              maxLength={150}
              defaultValue={filters.q}
              placeholder="Cari klaim, topik, atau kata kunci..."
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label sr-only" htmlFor="report-category">
            Kategori
          </label>
          <select id="report-category" name="category" defaultValue={filters.category}>
            <option value="">Semua Kategori</option>
            {Object.entries(categories).map(([value, title]) => (
              <option value={value} key={value}>
                {title}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label sr-only" htmlFor="report-verdict">
            Hasil pemeriksaan
          </label>
          <select id="report-verdict" name="verdict" defaultValue={filters.verdict}>
            <option value="">Semua Status</option>
            {Object.entries(verdicts).map(([value, title]) => (
              <option value={value} key={value}>
                {title}
              </option>
            ))}
          </select>
        </div>

        <button className="button primary" type="submit">
          Tampilkan
        </button>
        <Link className="button subtle" href="/reports">
          <RefreshIcon size={15} />
          Reset
        </Link>
      </form>

      {filtered && (
        <p className="hint" style={{ marginBottom: 14 }}>
          Filter aktif: {filters.q ? `“${filters.q}”` : "Semua klaim"}
          {filters.category ? ` · ${categories[filters.category as keyof typeof categories]}` : ""}
          {filters.verdict ? ` · ${verdicts[filters.verdict as keyof typeof verdicts]}` : ""} ·{" "}
          <Link className="text-link" href="/reports">
            Hapus filter
          </Link>
        </p>
      )}

      <Suspense key={reportsHref(filters)} fallback={<ReportsLoading />}>
        <ReportResults filters={filters} />
      </Suspense>
    </section>
  );
}
