"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { categories, reviewStatuses, safeSourceUrl, verdicts } from "@/lib/reports/validation.mjs";
import type { AuditEntry, EditorialSource, ReportDetail, ReportSummary } from "@/lib/reports/types";
import { PlusIcon, RefreshIcon, SearchIcon } from "./icons";
import { VerdictBadge } from "./verdict-badge";

async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(95000),
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Permintaan gagal. Coba lagi nanti.");
  return data;
}

const label = (map: Record<string, string>, value: string) => map[value] || value;
const timestamp = (value: string) => new Date(value).toLocaleString("id-ID");
const auditLabel = (value: string) => {
  const [table, operation] = value.split(":");
  return `${label({ reports: "Laporan", report_sources: "Sumber", report_private: "Catatan internal" }, table)}: ${label({ insert: "ditambahkan", update: "diperbarui", delete: "dihapus" }, operation)}`;
};

type AdminCounts = { draft: number; published: number; rejected: number; total: number };

export function AdminReportList() {
  const [status, setStatus] = useState("draft");
  const [category, setCategory] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ reports: ReportSummary[]; total: number; counts?: AdminCounts } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ status, page: String(page) });
    if (category) params.set("category", category);
    if (appliedQuery) params.set("q", appliedQuery);
    api(`/api/admin/reports?${params.toString()}`)
      .then(value => {
        if (active) {
          setResult(value);
          setError("");
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setError("Antrean belum dapat dimuat. Periksa sesi dan coba lagi.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [status, category, appliedQuery, page, refresh]);

  function reload() {
    setLoading(true);
    setError("");
    setRefresh(value => value + 1);
  }

  function resetFilters() {
    setLoading(true);
    setStatus("draft");
    setCategory("");
    setSearchInput("");
    setAppliedQuery("");
    setPage(1);
    setError("");
  }

  const formatCount = (n?: number) => (typeof n === "number" ? n.toLocaleString("id-ID") : "—");

  return (
    <div className="admin-stack">
      <div className="admin-header-row">
        <div>
          <h1>Antrean Tinjauan Redaksi</h1>
          <p>Kelola, tinjau, dan setujui laporan publik sebelum dipublikasikan resmi.</p>
        </div>
        <Link className="button primary" href="/admin/new">
          <PlusIcon size={16} />
          Buat draft
        </Link>
      </div>

      <div className="admin-kpi-grid" aria-label="Ringkasan status laporan">
        <div className="admin-kpi-card">
          <strong className="admin-kpi-value">{formatCount(result?.counts?.draft)}</strong>
          <span className="admin-kpi-label is-warning">Menunggu Tinjauan (Draft)</span>
        </div>
        <div className="admin-kpi-card">
          <strong className="admin-kpi-value">{formatCount(result?.counts?.published)}</strong>
          <span className="admin-kpi-label is-success">Dipublikasikan</span>
        </div>
        <div className="admin-kpi-card">
          <strong className="admin-kpi-value">{formatCount(result?.counts?.rejected)}</strong>
          <span className="admin-kpi-label is-danger">Diarsipkan</span>
        </div>
        <div className="admin-kpi-card">
          <strong className="admin-kpi-value">{formatCount(result?.counts?.total)}</strong>
          <span className="admin-kpi-label">Total Laporan</span>
        </div>
      </div>

      <form
        className="card admin-filters-bar"
        onSubmit={event => {
          event.preventDefault();
          setLoading(true);
          setAppliedQuery(searchInput.trim());
          setPage(1);
          setError("");
        }}
      >
        <div className="field">
          <label className="field-label sr-only" htmlFor="admin-search">
            Cari klaim
          </label>
          <div className="input-with-icon">
            <span className="input-icon">
              <SearchIcon size={16} />
            </span>
            <input
              id="admin-search"
              type="search"
              maxLength={150}
              placeholder="Cari klaim, topik, atau kata kunci..."
              value={searchInput}
              onChange={event => setSearchInput(event.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label sr-only" htmlFor="admin-category-filter">
            Kategori
          </label>
          <select
            id="admin-category-filter"
            value={category}
            onChange={event => {
              setLoading(true);
              setCategory(event.target.value);
              setPage(1);
              setError("");
            }}
          >
            <option value="">Semua Kategori</option>
            {Object.entries(categories).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label sr-only" htmlFor="report-status">
            Status tinjauan
          </label>
          <select
            id="report-status"
            value={status}
            onChange={event => {
              setLoading(true);
              setStatus(event.target.value);
              setPage(1);
              setError("");
            }}
          >
            <option value="all">Semua Status</option>
            {Object.entries(reviewStatuses).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <button className="button primary" type="submit">
          Cari
        </button>

        <div style={{ display: "flex", gap: 8 }}>
          <button className="button subtle" type="button" onClick={resetFilters}>
            <RefreshIcon size={15} />
            Reset
          </button>
          <button className="button subtle" type="button" onClick={reload}>
            Muat ulang
          </button>
        </div>
      </form>

      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : !result ? (
        <div className="card empty-state" role="status">
          <p>Memuat antrean…</p>
        </div>
      ) : result.reports.length === 0 ? (
        <div className="card empty-state">
          <h2>Belum ada laporan</h2>
          <p>Tidak ada laporan yang cocok dengan filter atau status ini.</p>
        </div>
      ) : (
        <div className={`reports-table-card${loading ? " is-refreshing" : ""}`} aria-busy={loading}>
          <div className="admin-table-head" aria-hidden="true">
            <span>ID</span>
            <span>Klaim &amp; Judul Laporan</span>
            <span>Hasil Tinjauan</span>
            <span>Status Workflow</span>
            <span style={{ textAlign: "right" }}>Tindakan Redaksi</span>
          </div>
          <div>
            {result.reports.map(report => (
              <article className="admin-table-row" key={report.id}>
                <div className="admin-id-cell">{report.id.slice(0, 8).toUpperCase()}</div>
                <div>
                  <span className="eyebrow" style={{ marginBottom: 4 }}>
                    {label(categories, report.category)}
                  </span>
                  <Link href={`/admin/${report.id}`} className="report-title-link">
                    {report.claim}
                  </Link>
                  <p className="hint" style={{ marginTop: 4 }}>
                    Diperbarui {timestamp(report.updated_at)}
                  </p>
                </div>
                <div>
                  <VerdictBadge value={report.verdict} />
                </div>
                <div>
                  <span className={`status-pill is-${report.review_status}`}>
                    {label(reviewStatuses, report.review_status)}
                  </span>
                </div>
                <div className="admin-row-actions">
                  <Link className="button subtle" href={`/admin/${report.id}`}>
                    Edit Laporan
                  </Link>
                  <Link className="button primary" href={`/admin/${report.id}`}>
                    Tinjau
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="table-footer-bar">
            <span className="hint" style={{ margin: 0 }}>
              Halaman {page} · {result.total} laporan
            </span>
            <nav className="report-pagination" aria-label="Halaman antrean">
              <button
                className="page-pill"
                type="button"
                disabled={page === 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage(page - 1);
                }}
              >
                Sebelumnya
              </button>
              <button
                className="page-pill"
                type="button"
                disabled={page * 20 >= result.total || loading}
                onClick={() => {
                  setLoading(true);
                  setPage(page + 1);
                }}
              >
                Berikutnya
              </button>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}

type Fields = {
  claim: string;
  category: string;
  verdict: string;
  summary: string;
  reasoning: string;
  adminNotes: string;
  sources: EditorialSource[];
};

const empty: Fields = {
  claim: "",
  category: "education",
  verdict: "unverified",
  summary: "",
  reasoning: "",
  adminNotes: "",
  sources: [],
};

export function AdminReportEditor({ id }: { id?: string }) {
  const router = useRouter();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [fields, setFields] = useState<Fields>(empty);
  const [loaded, setLoaded] = useState(!id);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!id) return;
    let active = true;
    api(`/api/admin/reports/${id}`)
      .then(data => {
        if (!active) return;
        const row: ReportDetail = data.report;
        setReport(row);
        setAudit(data.audit);
        setFields({
          claim: row.claim,
          category: row.category,
          verdict: row.verdict,
          summary: row.summary,
          reasoning: row.reasoning,
          adminNotes: row.report_private?.admin_notes || "",
          sources: row.report_sources
            .filter(source => !source.candidate_key)
            .map(source => ({
              url: source.source_url,
              title: source.source_title,
              excerpt: source.excerpt || "",
              publishedAt: source.source_published_at,
            })),
        });
        setDirty(false);
        setReviewed(false);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setError("Laporan belum dapat dimuat atau tidak ditemukan. Periksa sesi dan ID laporan.");
      });
    return () => {
      active = false;
    };
  }, [id, refresh]);

  const editable = !report || report.review_status === "draft";
  const autoAssessment = report?.report_private?.automated_assessment;
  const verdictMismatch =
    Boolean(autoAssessment) &&
    autoAssessment!.verdict !== "unverified" &&
    fields.verdict === "unverified";

  function change<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields(previous => ({ ...previous, [key]: value }));
    setDirty(true);
    setReviewed(false);
    setMessage("");
  }

  async function perform(action: string) {
    if (lock.current) return;
    if (action === "reject" && !window.confirm("Arsipkan draft ini? Laporan tetap tersimpan dan dapat dikembalikan ke draft.")) return;
    if (action === "retract" && !window.confirm("Tarik publikasi ini? Laporan akan disembunyikan dari publik dan dikembalikan ke draft.")) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "analyze") {
        const data = await api("/api/admin/reports/analyze", "POST", { text: fields.claim, category: fields.category });
        router.replace(`/admin/${data.report.id}`);
        return;
      }
      const body =
        action === "save"
          ? { ...fields, ...(id ? { expectedUpdatedAt: report?.updated_at } : {}) }
          : { action, expectedUpdatedAt: report?.updated_at, ...(action === "publish" ? { reviewed } : {}) };
      const data = await api(
        `/api/admin/reports${id ? `/${id}` : ""}`,
        action === "reject" ? "DELETE" : id ? "PATCH" : "POST",
        body,
      );
      if (!id) {
        router.replace(`/admin/${data.report.id}`);
        return;
      }
      setRefresh(value => value + 1);
      setMessage(action === "save" ? "Draft dan sumber berhasil disimpan." : "Status laporan berhasil diperbarui.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Permintaan gagal. Periksa antrean sebelum mengulangi.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!loaded) {
    return (
      <div className="card empty-state">
        <p role="status">Memuat laporan…</p>
        {error && (
          <p role="alert" className="alert error">
            {error}
          </p>
        )}
        <button
          className="button subtle"
          type="button"
          onClick={() => {
            setError("");
            setRefresh(value => value + 1);
          }}
        >
          Muat ulang
        </button>
      </div>
    );
  }

  const editorForm = (
    <form
      className="card form-card"
      onSubmit={event => {
        event.preventDefault();
        void perform("save");
      }}
    >
      <fieldset className="form-fields" disabled={busy || !editable}>
        <div className="field">
          <label className="field-label" htmlFor="claim">
            Klaim yang diperiksa
          </label>
          <textarea
            id="claim"
            rows={4}
            required
            minLength={20}
            maxLength={5000}
            value={fields.claim}
            onChange={event => change("claim", event.target.value)}
          />
        </div>

        <div className="admin-columns">
          <div className="field">
            <label className="field-label" htmlFor="category">
              Kategori
            </label>
            <select id="category" value={fields.category} onChange={event => change("category", event.target.value)}>
              {Object.entries(categories).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="verdict">
              Hasil tinjauan
            </label>
            <select
              id="verdict"
              disabled={!id}
              value={fields.verdict}
              onChange={event => change("verdict", event.target.value)}
            >
              {Object.entries(verdicts).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
            <p className="hint">
              Draft baru selalu belum terverifikasi. Valid/hoaks memerlukan bukti sesuai klaim, waktu, lokasi, dan
              konteks.
            </p>
          </div>
        </div>

        {verdictMismatch && editable && (
          <p className="notice" style={{ marginTop: 0, marginBottom: 18 }}>
            Pengingat: Penilaian otomatis menyarankan <strong>{label(verdicts, autoAssessment!.verdict)}</strong>,
            sedangkan <strong>Hasil tinjauan</strong> editorial masih <strong>Belum dapat diverifikasi</strong>. Jika
            Anda setuju dengan bukti tersebut, ubah dropdown Hasil tinjauan lalu klik <strong>Simpan draft</strong>{" "}
            sebelum memublikasikan.
          </p>
        )}

        <div className="field">
          <label className="field-label" htmlFor="summary">
            Ringkasan publik
          </label>
          <textarea
            id="summary"
            rows={3}
            maxLength={3000}
            value={fields.summary}
            onChange={event => change("summary", event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reasoning">
            Penjelasan dan hubungan bukti
          </label>
          <textarea
            id="reasoning"
            rows={6}
            maxLength={8000}
            value={fields.reasoning}
            onChange={event => change("reasoning", event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="admin-notes">
            Catatan internal (khusus admin)
          </label>
          <textarea
            id="admin-notes"
            rows={3}
            maxLength={5000}
            value={fields.adminNotes}
            onChange={event => change("adminNotes", event.target.value)}
          />
        </div>

        <h2>Sumber editorial</h2>
        <p className="hint">
          Masukkan sumber asli dan kutipan singkat yang relevan. Menambahkan tautan tidak otomatis membuktikan klaim.
        </p>

        {fields.sources.map((source, index) => (
          <fieldset className="admin-source" key={index}>
            <legend>Sumber {index + 1}</legend>
            {(
              [
                ["url", "URL sumber"],
                ["title", "Judul sumber"],
                ["excerpt", "Kutipan singkat"],
              ] as const
            ).map(([key, name]) => (
              <div className="field" key={key}>
                <label className="field-label" htmlFor={`source-${index}-${key}`}>
                  {name}
                </label>
                <input
                  id={`source-${index}-${key}`}
                  type={key === "url" ? "url" : "text"}
                  required={key !== "excerpt"}
                  maxLength={key === "title" ? 1000 : 2000}
                  value={source[key]}
                  onChange={event =>
                    change(
                      "sources",
                      fields.sources.map((item, i) => (i === index ? { ...item, [key]: event.target.value } : item)),
                    )
                  }
                />
              </div>
            ))}
            <div className="field">
              <label className="field-label" htmlFor={`source-${index}-date`}>
                Tanggal terbit (opsional)
              </label>
              <input
                id={`source-${index}-date`}
                type="date"
                value={source.publishedAt?.slice(0, 10) || ""}
                onChange={event =>
                  change(
                    "sources",
                    fields.sources.map((item, i) =>
                      i === index
                        ? { ...item, publishedAt: event.target.value ? `${event.target.value}T00:00:00Z` : null }
                        : item,
                    ),
                  )
                }
              />
            </div>
            <button
              type="button"
              className="button subtle"
              onClick={() => change("sources", fields.sources.filter((_, i) => i !== index))}
            >
              Hapus sumber {index + 1}
            </button>
          </fieldset>
        ))}

        <div className="admin-toolbar">
          <button
            type="button"
            className="button subtle"
            disabled={fields.sources.length >= 20}
            onClick={() =>
              change("sources", [...fields.sources, { url: "", title: "", excerpt: "", publishedAt: null }])
            }
          >
            Tambah sumber
          </button>
          <button className="button primary" type="submit">
            {busy ? "Memproses…" : "Simpan draft"}
          </button>
        </div>

        {!id && (
          <div className="notice">
            <p style={{ marginTop: 0 }}>
              Opsional: cari referensi dan buat penilaian otomatis dengan bantuan Gemini. Layanan analisis harus
              diaktifkan pengelola. Hasil tinjauan editorial dan persetujuan publikasi tetap ditentukan admin.
            </p>
            <button
              type="button"
              className="button subtle"
              disabled={fields.claim.trim().length < 20}
              onClick={() => void perform("analyze")}
            >
              Analisis teks menjadi draft
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );

  if (!report) {
    return (
      <div className="admin-stack">
        {editorForm}
        {busy && <p role="status">Memproses permintaan…</p>}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="admin-stack">
      <div className="notice" style={{ marginTop: 0 }}>
        Status: {label(reviewStatuses, report.review_status)} · Diperbarui {timestamp(report.updated_at)}.{" "}
        {editable ? "Perubahan disimpan sebagai draft." : "Kembalikan ke draft sebelum mengedit."}
      </div>

      {busy && <p role="status" style={{ margin: 0 }}>Memproses permintaan…</p>}
      {error && (
        <p className="alert error" role="alert" style={{ marginTop: 0 }}>
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status" style={{ marginTop: 0 }}>
          {message}
        </p>
      )}

      <div className="admin-editor-grid">
        <div className="admin-editor-main">{editorForm}</div>

        <aside className="admin-editor-aside">
          {autoAssessment && (
            <section className="card form-card">
              <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Penilaian otomatis saat pemeriksaan</h2>
              <VerdictBadge value={autoAssessment.verdict} />
              <p style={{ marginTop: 12, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                {autoAssessment.reason}
              </p>
              <p className="hint" style={{ marginBottom: 0 }}>
                Penilaian ini terpisah dari hasil tinjauan editorial. Periksa bukti, tentukan{" "}
                <strong>Hasil tinjauan</strong>, klik <strong>Simpan draft</strong>, lalu setujui publikasi.
              </p>
            </section>
          )}

          <section className="card form-card">
            <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Keputusan editorial</h2>
            {dirty && <p className="notice">Simpan perubahan sebelum mengubah status.</p>}
            <fieldset className="form-fields" disabled={busy || dirty}>
              {report.review_status === "draft" ? (
                <>
                  <label className="admin-review-check">
                    <input
                      type="checkbox"
                      checked={reviewed}
                      onChange={event => setReviewed(event.target.checked)}
                    />
                    Saya telah memeriksa sumber, klaim, waktu, lokasi dan konteks serta menyetujui penjelasan dan hasil
                    laporan ini.
                  </label>
                  <div className="admin-toolbar">
                    <button
                      className="button primary"
                      type="button"
                      disabled={!reviewed}
                      onClick={() => void perform("publish")}
                    >
                      Setujui dan publikasikan
                    </button>
                    <button className="button subtle" type="button" onClick={() => void perform("reject")}>
                      Arsipkan draft
                    </button>
                  </div>
                  <p className="hint" style={{ marginBottom: 0 }}>
                    Arsip menyembunyikan laporan dan mempertahankan audit. Laporan dapat dikembalikan ke draft.
                  </p>
                </>
              ) : (
                <button
                  className="button subtle"
                  type="button"
                  onClick={() => void perform(report.review_status === "published" ? "retract" : "restore")}
                >
                  {report.review_status === "published" ? "Tarik publikasi ke draft" : "Kembalikan ke draft"}
                </button>
              )}
            </fieldset>
          </section>

          {report.report_sources.some(source => source.candidate_key) && (
            <section className="card form-card">
              <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Kandidat referensi hasil pencarian</h2>
              <p className="hint" style={{ marginTop: 0 }}>
                Referensi dan kutipan membantu review, belum membuktikan kecocokan konteks. Provenance dipertahankan saat
                draft diedit.
              </p>
              {report.report_sources
                .filter(source => source.candidate_key)
                .map(source => (
                  <article className="admin-source" key={source.id}>
                    <h3 style={{ marginTop: 0, fontSize: "0.98rem" }}>
                      {safeSourceUrl(source.source_url) ? (
                        <a
                          className="text-link"
                          href={safeSourceUrl(source.source_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {source.source_title} ↗
                        </a>
                      ) : (
                        source.source_title
                      )}
                    </h3>
                    <p style={{ fontSize: "0.88rem" }}>{source.matched_claim}</p>
                    <p className="hint">
                      {source.publisher} ·{" "}
                      {source.evidence_kind === "claim_review_metadata"
                        ? "Metadata ClaimReview; isi tidak diambil otomatis"
                        : "Referensi web; periksa isi dan tanggal sumber"}
                    </p>
                    {source.excerpt && <blockquote className="source-excerpt">{source.excerpt}</blockquote>}
                    <p className="hint" style={{ marginBottom: 0 }}>
                      Tanggal terbit:{" "}
                      {source.source_published_at ? timestamp(source.source_published_at) : "Tidak tersedia"} · Tanggal
                      ulasan: {source.review_date ? timestamp(source.review_date) : "Tidak tersedia"}
                    </p>
                  </article>
                ))}
            </section>
          )}

          <section className="card form-card">
            <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Riwayat perubahan</h2>
            <p className="hint" style={{ marginTop: 0 }}>
              Menampilkan maksimal 50 aktivitas terbaru. Identitas dan waktu dicatat oleh database.
            </p>
            <ul className="admin-audit" style={{ marginBottom: 0 }}>
              {audit.map(entry => (
                <li key={entry.id}>
                  <strong>{auditLabel(entry.action)}</strong> · {timestamp(entry.happened_at)}
                  <br />
                  <span className="hint">Admin: {entry.actor_id || "Proses sistem"}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
