"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { parseCheckInput } from "@/lib/check-input.mjs";
import { parseCheckResult } from "@/lib/check-result.mjs";
import { FileTextIcon, LinkIcon, SearchIcon } from "./icons";
import { VerdictBadge } from "./verdict-badge";

const resultGuidance = {
  valid: { title: "Ada bukti yang mendukung", description: "Periksa sumber dan tanggalnya sebelum membagikan kabar ini." },
  hoax: { title: "Jangan sebarkan", description: "Bukti yang ditemukan membantah klaim ini. Jangan teruskan pesan ini sebagai fakta." },
  unverified: { title: "Jangan sebarkan dulu", description: "Kabar ini belum bisa dipastikan. Tunggu bukti yang jelas sebelum meneruskannya." },
};

export function CheckForm() {
  const id = useId();
  const [inputType, setInputType] = useState<"url" | "text">("text");
  const [values, setValues] = useState({ text: "", url: "" });
  const [category, setCategory] = useState("education");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof parseCheckResult>>(null);
  const guidance = result ? resultGuidance[result.verdict] : null;
  const resultRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!result) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [result]);

  const busy = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  function clearFeedback() {
    setError("");
    setResult(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    clearFeedback();
    const parsed = parseCheckInput({ inputType, input: values[inputType], category });
    if (!parsed.ok) {
      setError(parsed.reason || "Periksa kembali masukan Anda.");
      inputRef.current?.focus();
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
        signal: AbortSignal.timeout(95000),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(
          typeof body?.error?.message === "string" && body.error.message.length <= 600
            ? body.error.message
            : "Pemeriksaan belum berhasil. Silakan coba lagi.",
        );
        return;
      }
      const checked = parseCheckResult(body);
      if (!checked) {
        setError("Respons layanan belum dapat ditampilkan. Silakan coba lagi nanti.");
        return;
      }
      setResult(checked);
    } catch {
      setError("Layanan belum dapat dihubungi atau waktu tunggu habis. Periksa koneksi dan coba lagi.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="check-widget">
      <form className="card form-card" onSubmit={onSubmit} noValidate aria-busy={loading}>
        <fieldset disabled={loading} className="form-fields">
          <fieldset className="toggle-wrap">
            <legend className="sr-only">Jenis masukan</legend>
            <div className="check-tabs">
              {(["url", "text"] as const).map(mode => (
                <label key={mode} className={`check-tab${inputType === mode ? " selected" : ""}`}>
                  <input
                    type="radio"
                    name={`${id}-mode`}
                    checked={inputType === mode}
                    onChange={() => {
                      setInputType(mode);
                      clearFeedback();
                    }}
                  />
                  {mode === "url" ? <LinkIcon size={16} /> : <FileTextIcon size={16} />}
                  {mode === "url" ? "Tautan berita" : "Teks berita"}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="check-form-body">
            {inputType === "url" ? (
              <div className="check-inline-row">
                <div className="field">
                  <label className="field-label sr-only" htmlFor={`${id}-input`}>
                    Tautan artikel
                  </label>
                  <div className="input-with-icon">
                    <span className="input-icon">
                      <LinkIcon size={16} />
                    </span>
                    <input
                      ref={node => {
                        inputRef.current = node;
                      }}
                      id={`${id}-input`}
                      type="url"
                      required
                      maxLength={2000}
                      placeholder="Masukkan URL artikel atau berita publik (https://...)"
                      value={values.url}
                      aria-invalid={!!error}
                      aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
                      onChange={e => {
                        setValues({ ...values, url: e.target.value });
                        clearFeedback();
                      }}
                    />
                  </div>
                </div>

                <div className="field">
                  <label className="field-label sr-only" htmlFor={`${id}-category`}>
                    Topik berita
                  </label>
                  <select
                    id={`${id}-category`}
                    value={category}
                    onChange={e => {
                      setCategory(e.target.value);
                      clearFeedback();
                    }}
                  >
                    <option value="education">Pendidikan</option>
                    <option value="politics">Politik</option>
                    <option value="conservation">Konservasi Alam</option>
                  </select>
                </div>

                <button className="button primary check-submit-btn" type="submit" disabled={loading}>
                  <SearchIcon size={16} />
                  {loading ? "Memproses klaim…" : "Periksa Sekarang"}
                </button>
              </div>
            ) : (
              <div>
                <div className="field">
                  <label className="field-label" htmlFor={`${id}-input`}>
                    Klaim yang ingin diperiksa
                  </label>
                  <textarea
                    ref={node => {
                      inputRef.current = node;
                    }}
                    id={`${id}-input`}
                    required
                    minLength={20}
                    maxLength={5000}
                    rows={4}
                    placeholder="Tuliskan klaim atau kutipan berita beserta waktu, lokasi, dan konteksnya..."
                    value={values.text}
                    aria-invalid={!!error}
                    aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
                    onChange={e => {
                      setValues({ ...values, text: e.target.value });
                      clearFeedback();
                    }}
                  />
                </div>
                <div className="check-text-bottom">
                  <div className="field">
                    <label className="field-label" htmlFor={`${id}-category`}>
                      Topik berita
                    </label>
                    <select
                      id={`${id}-category`}
                      value={category}
                      onChange={e => {
                        setCategory(e.target.value);
                        clearFeedback();
                      }}
                    >
                      <option value="education">Pendidikan</option>
                      <option value="politics">Politik</option>
                      <option value="conservation">Konservasi Alam</option>
                    </select>
                  </div>
                  <button className="button primary check-submit-btn" type="submit" disabled={loading}>
                    <SearchIcon size={16} />
                    {loading ? "Memproses klaim…" : "Periksa Sekarang"}
                  </button>
                </div>
              </div>
            )}

            <div className="check-hint-row">
              <p id={`${id}-hint`} className="hint">
                {inputType === "url"
                  ? "Gunakan artikel HTTP/HTTPS publik tanpa informasi login. Akses tautan dapat dibatasi pengelola."
                  : `${values.text.trim().length.toLocaleString("id-ID")} / 5.000 karakter · minimal 20 karakter`}
              </p>
            </div>

            <div aria-live="polite">
              {loading && (
                <p className="hint">
                  Sedang memeriksa kabar dan mencari sumber pendukung. Hasil akan tampil di sini.
                </p>
              )}
            </div>

            {error && (
              <div id={`${id}-error`} className="alert error" role="alert">
                {error} Anda dapat memperbaiki input atau mencoba kembali.
              </div>
            )}

            <p className="form-note">
              Hasil analisis AI bersifat bantuan awal, bukan keputusan final. Tanpa bukti memadai, hasil tetap
              belum dapat diverifikasi. Laporan publik ditinjau langsung oleh tim redaksi Detect-In.
            </p>
          </div>
        </fieldset>
      </form>

      {result && guidance && (
        <section
          ref={resultRef}
          tabIndex={-1}
          className="card result"
          role="status"
          aria-label="Hasil awal pemeriksaan"
        >
          <div className="result-guidance">
            <p className="eyebrow">Saran untuk Anda</p>
            <h2>{guidance.title}</h2>
            <p>{guidance.description}</p>
            <VerdictBadge value={result.verdict} />
          </div>
          <p className="result-caveat">
            Ini penilaian otomatis berdasarkan bukti yang ditemukan, bukan kepastian.
          </p>
          <div className="result-claim">
            <h3>Kabar yang diperiksa</h3>
            <p>{result.claim}</p>
          </div>
          <details className="result-details">
            <summary>Lihat alasan dan sumber</summary>
            <div className="result-details-content">
              <p className="eyebrow">Penilaian otomatis</p>
              <p>{result.summary}</p>
              <p>{result.reason}</p>
              {result.sources.length > 0 ? (
                <>
                  <h3>Sumber yang ditemukan</h3>
                  <ul>
                    {result.sources.map((source, index) => (
                      <li key={`${source.url}-${index}`}>
                        <a
                          className="text-link"
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {source.title} ↗
                        </a>
                        <p className="hint">
                          {source.publisher} ·{" "}
                          {source.kind === "claim_review_metadata" ? "Tanggal ulasan" : "Tanggal terbit"}:{" "}
                          {(source.kind === "claim_review_metadata" ? source.reviewedAt : source.publishedAt)
                            ? new Date(
                                (source.kind === "claim_review_metadata"
                                  ? source.reviewedAt
                                  : source.publishedAt)!,
                              ).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })
                            : "Tidak tersedia"}
                        </p>
                        {source.kind === "web_source_content" && (
                          <p className="hint">
                            Isi sumber dibaca untuk pembandingan.{" "}
                            {source.excerpt
                              ? "Kutipan di bawah dicocokkan dengan teks yang tersedia."
                              : "Belum ada kutipan yang cukup relevan."}
                          </p>
                        )}
                        {source.kind === "web_search_metadata" && (
                          <p className="hint">
                            Tautan ditemukan, tetapi isi sumber belum dapat dibaca. Tautan ini belum menjadi bukti isi
                            klaim.
                          </p>
                        )}
                        {source.excerpt && <blockquote className="source-excerpt">{source.excerpt}</blockquote>}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Belum ada kandidat referensi yang ditemukan untuk klaim ini.</p>
              )}
              <ul className="hint">
                {result.limitations.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
              <p className="notice">{result.notice}</p>
              <p className="hint">
                {result.cached
                  ? "Menampilkan penilaian tersimpan untuk masukan yang sama."
                  : "Penilaian selesai. Draft tersimpan untuk tinjauan publikasi oleh admin."}
              </p>
              <p className="hint">ID draft: {result.id}. Draft belum tersedia pada daftar laporan publik.</p>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
