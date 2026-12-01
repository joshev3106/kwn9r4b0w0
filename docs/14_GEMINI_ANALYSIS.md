# AI-01 — Modul Gemini server

## Status akhir

AI-04 (Full Wrapper Tavily-Only & Ketahanan Error):
- **Alur Tavily-only:** Pencarian bukti kini sepenuhnya memakai Tavily (`WEB_SEARCH_ENABLED` + `TAVILY_API_KEY`); Google Fact Check API tidak lagi dipanggil di alur publik (`/api/check`) maupun admin (`/api/admin/reports/analyze`). Cache policy diperbarui ke `check-v4-tavily-wrapper` tanpa mereset budget.
- **Ekstraksi tahan bullet & fallback teks utuh (`claim-extraction.mjs`):** `normalizeClaimText()` menghapus bullet/penomoran di awal baris (`- `, `* `, `• `, `1. `, `2)`). `locateSentenceSpan()` mengizinkan tanda kutip/bullet di tepi tidak ikut disalin. Bila `wholeTextFallback: true` dan kutipan model tidak cocok verbatim pada teks `<= 1000` karakter, seluruh teks normalisasi dipakai sebagai klaim (`wholeTextFallback: true`), konteks tidak valid dijadikan `null`, dan query tidak valid jatuh ke teks klaim (`maxOutputTokens: 4096`, batas `timeoutMs` 30s, wiring server 15s).
- **Comparator full wrapper (`evidence-comparison.mjs`):** Urutan field schema disusun `comparisons → reason → summary → verdict → limitations` (`maxOutputTokens: 8192`, batas `timeoutMs` 45s, wiring server 35s). Payload menyertakan tanggal server `today`, status `trustedSource`, dan `publishedAt`; instruksi menegaskan hanya memakai isi `documents` serta membatasi sumber non-tepercaya hanya sebagai konteks tambahan. Total input JSON dinaikkan ke 80.000 byte dengan mengutamakan dokumen `trustedSource` dan membuang dokumen non-tepercaya dari belakang bila melebihi batas. Kutipan/ID kalimat rusak pada satu dokumen diturunkan per item menjadi `unclear` (`coverage: "none"`, `quote: null`) dan dokumen yang dilewati model ditambahkan sebagai `unclear`, alih-alih menggagalkan seluruh analisis dengan 503.
- **Ketahanan Gemini (`server.ts`):** `createGenerate(timeoutMs)` meneruskan `httpOptions.timeout` sesuai pemanggil dan melakukan retry 1x (jeda 1,5 detik yang menghormati `AbortSignal`) hanya untuk status `429, 500, 502, 503, 504` ketika sisa budget waktu mencukupi; `400/401/403/404` tidak di-retry dan `thinkingConfig` tidak ditambahkan.
- **Gerbang domain tepercaya (`trusted-domains.mjs` & `automated-assessment.mjs`):** `isTrustedHost()` / `isTrustedUrl()` membatasi sumber yang dihitung ke syarat `>= 2` kelompok domain berbeda pada penilaian otomatis (`valid`/`hoax`). Sumber non-tepercaya tetap dapat tampil sebagai konteks namun menghasilkan `unverified` (`insufficient_sources`). Konflik bukti antar sumber tepercaya juga memaksa `unverified` (`conflicting_evidence`). Pengelompokan domain tetap 2 label agar konsisten dengan SQL `complete_check`.

AI-02: hasil check sekarang memakai penilaian otomatis Valid/Hoaks/unverified sesuai isi/quote/coverage/konteks dan beberapa sumber searah. Comparator menambah coverage full/partial/none; programmatic gate menghitung penilaian, bukan menerima verdict/confidence mentah. Penilaian tersimpan privat, hasil editorial laporan tetap unverified/draft sampai admin menentukan keputusan publik. Batasan dan acceptance: [AI-02](23_AUTOMATED_ASSESSMENT.md). Kebijakan semua hasil otomatis unverified di riwayat AI-01/DATA-04 berikut adalah sebelum perubahan ini.

DATA-04 selesai lokal, 31 Oktober 2026: mode WEB_SEARCH_ENABLED menambah query Gemini, retrieval Tavily Search/Extract/safe-fetch dan comparator isi sumber di check/admin analyze. Model wajib satu hasil per dokumen dan memilih quoteSentenceId; server mengambil satu kalimat asli unik 20–1000 karakter, memvalidasi hash/span dan menyimpan draft unverified. Model tidak mengetik ulang kutipan. Tidak ada sumber/quote yang dipaksakan valid atau auto-publish. Verify 116 tests dan live PISA 3 isi sumber/3 quote/draft/cache/browser PASS; sumber primer tidak dijamin. Detail/status/batas: [DATA-04](22_TAVILY_EVIDENCE.md), TASKS.md dan docs/09. Paragraf INT-01 di bawah merekam keadaan sebelum mode web.

Pembaruan INT-01, 31 Oktober 2026: /api/check dan form publik kini terhubung ke ekstraksi/pencarian/analisis metadata + draft/provenance atomik, dengan budget/rate/cache/lease bersama. Analisis lokal dan URL lokal sudah diaktifkan setelah uji, final tetap unverified/draft. Probe teks nyata lulus dengan 3 kandidat dan draft/cache; URL contoh berhenti no_factual_claim tanpa draft. Full-text comparator bukan otomatis aktif pada alur ini. Detail terkini: docs/19_CHECK_INTEGRATION.md; keterangan validation-only dalam riwayat berikut sudah lewat.

**DONE untuk modul AI server.** Model `gemini-3.5-flash-lite` berhasil menjalankan acceptance live pada fixture fiktif: ekstraksi klaim, JSON analysis/citation allowlist, serta perbandingan isi sumber dengan quote provenance. BE-03 menyediakan CRUD/approval; INT-01 kini menghubungkan formulir publik ke analisis metadata dan draft atomik.

Provider DATA-03 sebelumnya lulus probe live HTTP 200 dengan 5 kandidat; pengguna melaporkan kuota 300 request/menit. INT-01 menambahkan shared rate/budget/cache/lease, worker draft dan endpoint publik terintegrasi; probe teks mendapat 3 kandidat serta draft/cache. Endpoint admin analyze kini memakai service yang sama setelah auth, namun probe live sesi INT-01 dilakukan lewat /api/check, bukan mengklaim endpoint admin live terpisah sudah diuji.

## Modul dan batas kepercayaan

- `claim-extraction.mjs`: ekstraksi maksimal satu kandidat klaim, 1–3 kalimat utuh sepanjang 20–1000 karakter, dari teks maksimum 12.000 karakter. Quote harus exact substring unik; span UTF-16 dan SHA-256 dihitung server terhadap teks masukan, bukan HTML asli. Subject/time/location harus substring literal quote atau null. Waktu relatif tidak diberi tahun rekaan. `verbatim=true` membuktikan provenance teks, bukan factuality; `factualityVerified=false`.
- `evidence-analysis.mjs`: JSON schema dan validasi field persis, claim/category tidak berubah, reviewStatus draft, allowlist ID, panjang/array bounded. URL/citation karangan, confidence/extra fields, auto-publish dan drift klaim ditolak. Metadata ClaimReview/rating bukan bukti kesimpulan, sehingga final verdict selalu unverified dengan penjelasan netral server. Usulan model terpisah sebagai proposedAnalysis, untrusted dan untuk calon tinjauan admin saja.
- `evidence-comparison.mjs`: maksimal lima dokumen server yang terkait ID dan URL kandidat. Teks maksimum 12.000 karakter per dokumen, total input JSON 48.000 byte. Model mengusulkan supports/contradicts/unclear serta context actor/time/location/event. Kutipan harus benar-benar ada pada dokumen terkait, unik dan berupa 1–3 kalimat utuh; server mencatat hash/span. Relation yang tegas wajib quote; unclear boleh null. ID salah/quote buatan/source omission membatalkan comparison.
- `claim-pipeline.mjs`: ekstraksi → retrieval → optional full-text comparison → analysis. Tidak punya kemampuan menulis database atau publikasi. No-factual-claim menghentikan proses. Error retrieval/model/comparison tidak disamarkan sebagai bukti kosong atau fallback sukses. Label konteks mekanis membantu review; tanpa flags pun contextVerified tetap false.
- `server.ts`: SDK resmi @google/genai, server-only, key dari GEMINI_API_KEY, model eksplisit GEMINI_MODEL. Entry point reviewTextForAdmin memeriksa getUser + allowlist dan kesiapan provider sebelum model spend. Lower-level comparator dapat dipakai alur BE-03 dengan dokumen yang disediakan server; adapter pencarian belum otomatis mengambil isi URL reviewer karena izin/rate-limit tetap harus dipenuhi.

## Kebijakan verdict MVP

Kecocokan kata, quote yang benar-benar muncul, rating sumber, maupun label konteks dari model tidak cukup untuk menetapkan fakta. Karena belum ada pemeriksaan editorial tepercaya yang mengotorisasi verdict otomatis, **semua draft otomatis tetap unverified**, termasuk usulan model valid/hoax atau dokumen yang dilabeli matches oleh model. Ini keputusan fail-closed MVP, bukan klaim semantic truth verification otomatis sudah terpecahkan.

Jika full-text comparison tersedia, draft menjelaskan bahwa isi sumber sudah dibandingkan tetapi konteks/kesimpulan masih perlu review admin. EvidenceIds final hanya dari sumber dengan quote provenance yang lolos. Kutipan yang tidak ada di teks, ambiguitas atau error comparison menggagalkan tahap itu. Klaim yang berbeda tahun, negasi atau peristiwa diuji; kandidat bernegasi tidak otomatis dibuang karena bisa merupakan sanggahan yang relevan.

ProposedAnalysis, comparisons dan context labels tetap untrusted/editorial-only. Jangan menjadikannya verdict publik tanpa review admin. Tidak ada confidence probabilistik, sumber baru, atau URL keluaran model yang dipercaya.

## Konfigurasi dan pengendalian request

```env
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_ANALYSIS_ENABLED=false
```

Key tetap di `.env.local`, tidak dicetak atau dikirim dalam contents. Flag default false; tidak diubah otomatis pada sesi penyelesaian. Model mengikuti nilai environment tanpa fallback. Tidak mengaktifkan Google Search Grounding, URL context, code execution, web tools, billing atau cloud migration.

SDK memakai Developer API (`vertexai:false`), timeout 15 detik dan attempts=1, tanpa retry aplikasi. Deadline mencakup generate; output maksimum 16.000 byte (ekstraksi 8.000), token analisis/ekstraksi 2048, comparison 3072. Abort client bukan jaminan operasi remote/billing berhenti. Claim/source text diperlakukan sebagai data tidak tepercaya dalam system instruction yang terpisah; ini mitigasi prompt injection, bukan kekebalan model.

Provider error/disabled/key tidak tersedia → evidence_unavailable dengan draft null. Pencarian sukses no_candidates → draft unverified tanpa memanggil tahap analisis model. Error model dibedakan menjadi model_not_found, model_access_denied, model_request_rejected, model_rate_limited, model_unavailable dan model_timeout, tanpa response mentah.

## Bukti acceptance

- `npm.cmd run test:gemini` awal setelah model diganti pengguna: PASS dua request generasi (ekstraksi + metadata analysis).
- Probe final yang diperluas: PASS tiga request (ekstraksi + analysis + full-text comparison). Fixture sepenuhnya fiktif, URL example.org tidak diambil, tidak ada laporan/akun/data DB yang ditulis. Lima request generasi sukses dalam sesi penyelesaian; bukan benchmark kualitas atau bukti kebenaran berita.
- Unit/SQL regression mencakup no evidence/no call, invalid output/IDs/URLs, context drift, sumber salah tahun/negasi, metadata downgrade, full-text quotes, injection, timeout dan quota errors. Hasil final dicatat di TASKS.md dan docs/09_TEST_PLAN.md.
- Tidak mengulang integrasi Supabase/HTTP karena rute/database tidak berubah. Tidak menguji UI/browser atau pipeline publik yang belum disambungkan.

## Command opt-in

`npm.cmd run check:gemini` hanya mengambil metadata model; metadata sukses tidak menjamin generate berhasil. `npm.cmd run test:gemini` melakukan sampai tiga request generasi live dengan fixture, membutuhkan key/model aktif dan dapat memakai kuota/biaya. Tidak termasuk npm test. Jangan menjalankannya berulang tanpa alasan verifikasi baru.

## Riwayat 404

Pada sesi sebelumnya model lama mengembalikan metadata tetapi generation probe gagal HTTP 404 dua kali. Itu dicatat sebagai FAILED. Pengguna kemudian mengubah GEMINI_MODEL menjadi gemini-3.5-flash-lite; probe sekarang PASS. Tidak menyimpulkan semua model 2.5 telah dimatikan secara universal atau mengganti key/billing secara otomatis.

Referensi resmi: [structured output](https://ai.google.dev/gemini-api/docs/generate-content/structured-output), [SDK HTTP options](https://googleapis.github.io/js-genai/release_docs/interfaces/types.HttpOptions.html), [Models API](https://ai.google.dev/api/models), [deprecation](https://ai.google.dev/gemini-api/docs/deprecations), dan [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite).
# Pembaruan BE-03

Pipeline internal kini menyertakan kandidat `sources` pada hasilnya untuk sink `saveAnalysisDraft`. Endpoint admin `POST /api/admin/reports/analyze` menghubungkan ekstraksi/pencarian/analisis metadata dengan penyimpanan atomik report, batasan dalam catatan privat dan provenance sumber. Tetap unverified/draft, tanpa mengambil artikel/full-text otomatis dan tanpa membuka `/api/check`. Aktivasi provider mengikuti environment pengguna, tidak diubah agen. Sink diuji dengan fixture terinjeksi pada unit/SQL serta Auth/PostgREST nyata; endpoint provider live baru ini belum diuji pada sesi BE-03. Panduan terbaru: [pengelolaan laporan](15_ADMIN_REPORTS.md). Keterangan integrasi belum tersedia di bagian historis berikut merujuk keadaan sebelum BE-03.

