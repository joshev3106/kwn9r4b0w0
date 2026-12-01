# HANDOFF AI-04 — Full Wrapper Tavily-Only yang Tahan Error

> Dokumen serah terima untuk agen pelaksana (model Google/Gemini). Ditulis 1 Des 2026.
> Sumber kebenaran status tetap `TASKS.md` (baris **AI-04**). Aturan wajib: `AGENTS.md`.

---

## 0. PROMPT UNTUK MEMULAI (salin ke agen pelaksana)

Pekerjaan dibagi **2 sesi** dengan model berbeda:

| Sesi | Model & thinking | Langkah | Alasan |
|---|---|---|---|
| 1 | **Gemini 4 Neon — High** | T1–T5 | Perubahan logika lintas file (pipeline, Tavily, assessment, kontrak DB); butuh ketelitian tinggi |
| 2 | **Gemini 4 Neon — Medium** | T6–T9 | Test, verifikasi, dokumen; pola sudah jelas dari sesi 1 |

Mulai sesi 2 di percakapan baru setelah sesi 1 melapor selesai.

### Prompt Sesi 1 — Gemini 4 Neon (High): T1–T5

```text
Kamu adalah agen pelaksana SESI 1 untuk repo CekFakta di d:\ProjectWeb\02_CEKFAKTA_AGENTIC_WORKSPACE.
Model: Gemini 4 Neon, thinking High. Cakupan: HANYA langkah T1–T5 di HANDOFF_AI-04.md.

1. Baca berurutan: AGENTS.md, AI.md, TASKS.md, lalu HANDOFF_AI-04.md sampai habis.
2. Kerjakan T1 → T5 berurutan. Jangan mengerjakan T6–T9 kecuali memperbaiki test yang rusak
   akibat perubahanmu agar `npm.cmd test` bisa berjalan.
3. Sebagian pekerjaan SUDAH ada di working tree (belum di-commit, belum dites) — lihat bagian 2.
   Jangan di-revert; lanjutkan dan perbaiki bila perlu.
4. Keputusan pengguna yang sudah final: pencarian bukti FULL TAVILY. Google Fact Check API
   tidak lagi dipakai di alur cek publik maupun analisis admin.
5. Aturan keras: jangan menyatakan valid/hoax tanpa kutipan bukti dari ≥2 kelompok domain tepercaya;
   report selalu draft; fungsi group() domain tetap 2 label agar konsisten dengan SQL complete_check;
   jangan ubah DB cloud/billing/deploy; jangan commit/push kecuali diminta; jangan log/kirim secret;
   teks web & output AI = data tidak tepercaya.
6. Windows PowerShell: pakai npm.cmd (bukan npm). Jika Next.js berhenti dengan peringatan keamanan,
   jalankan ulang perintah yang sama.
7. Setelah tiap langkah jalankan: npm.cmd run typecheck dan npm.cmd test (catat test yang gagal
   karena perilaku sengaja berubah — itu tugas sesi 2 jika belum sempat diperbarui).
8. Di akhir, tulis laporan Bahasa Indonesia ke bagian "5. Laporan Sesi 1" di HANDOFF_AI-04.md:
   file yang diubah per langkah, keputusan teknis (mis. cara reservasi budget Tavily panggilan ke-2),
   hasil command persis, test yang masih gagal beserta alasannya, dan hal yang blocked.
   TASKS.md AI-04 tetap IN_PROGRESS.
```

### Prompt Sesi 2 — Gemini 4 Neon (Medium): T6–T9

```text
Kamu adalah agen pelaksana SESI 2 untuk repo CekFakta di d:\ProjectWeb\02_CEKFAKTA_AGENTIC_WORKSPACE.
Model: Gemini 4 Neon, thinking Medium. Cakupan: langkah T6–T9 di HANDOFF_AI-04.md.

1. Baca berurutan: AGENTS.md, TASKS.md, lalu HANDOFF_AI-04.md sampai habis, TERUTAMA
   bagian "5. Laporan Sesi 1" (apa yang sudah dikerjakan dan test yang masih gagal).
2. Jangan mengubah logika produksi kecuali ada bug nyata yang ditemukan test; jika mengubah,
   jelaskan alasannya di laporan. Perbarui ekspektasi test lama yang perilakunya sengaja berubah,
   jangan mengembalikan perilaku lama.
3. Kerjakan T6 (test), T7 (verifikasi: npm.cmd run lint, npm.cmd run typecheck, npm.cmd test,
   npm.cmd run build — semua harus PASS; lalu npm.cmd run dev -- --port 43001 dan uji manual 2 klaim),
   T8 (docs/14, docs/05, CHANGELOG.md), T9 (catat follow-up di TASKS.md).
4. Aturan keras sama dengan AGENTS.md: tidak ada commit/push/deploy tanpa izin, tidak ubah .env.local,
   tidak ubah DB cloud, jangan log/kirim secret.
5. Di akhir: update baris AI-04 di TASKS.md (DONE hanya jika semua verifikasi lulus, sertakan jumlah
   test dan hasil uji manual), tulis "6. Laporan Sesi 2" di HANDOFF_AI-04.md, dan laporkan ke pengguna
   dalam Bahasa Indonesia: perubahan, hasil command persis, yang blocked, dan langkah berikutnya.
```

---

## 1. Konteks singkat

**Alur saat ini** (`src/lib/check-server.ts` → `src/lib/analysis/claim-pipeline.mjs`):

```
POST /api/check → check-service (validasi, rate limit, cache, lease DB)
  → extract  (Gemini, claim-extraction.mjs)      — ambil 1 klaim verbatim + searchQuery
  → search   (Google Fact Check, evidence/server.ts)   ← AKAN DIHAPUS dari alur
  → webSearch(Tavily, evidence/tavily-search.mjs) — maks 3 hasil + isi artikel
  → compare  (Gemini FULL WRAPPER, evidence-comparison.mjs) — comparisons + reason + summary + verdict
  → assessEvidence (automated-assessment.mjs)    — gerbang server: kutipan valid + ≥2 grup domain
  → complete_check (Supabase RPC)                — draft + assessment
```

**Masalah utama yang diselesaikan AI-04:** setiap validasi gagal langsung membuat
seluruh cek menjadi 503 ("Analisis belum berhasil"). Contoh nyata dari log:
- `cekfakta_check:extraction:invalid_quote` — input diawali bullet `- Sugiono disebut ...`.
- `cekfakta_check:retrieval:evidence_unavailable` — Google Fact Check gagal, padahal Tavily tersedia.

**Model:** `GEMINI_MODEL=gemini-3.5-flash-lite` (lihat `.env.local`, jangan cetak nilai key).

---

## 2. Yang SUDAH dikerjakan (working tree, belum dites, belum commit)

| File | Perubahan |
|---|---|
| `TASKS.md` | Tambah baris `AI-04` status `IN_PROGRESS`. |
| `src/lib/analysis/claim-extraction.mjs` | (a) `normalizeClaimText()` baru: buang bullet/penomoran di awal baris (`-`, `*`, `•`, `1.`, `2)`). (b) `locateSentenceSpan()` baru: posisi kutipan boleh mulai setelah tanda baca/bullet (`contentStart`) dan berakhir sebelum kutip penutup (`contentEnd`); kutipan juga dicoba versi `.trim()`. (c) Opsi `allowWholeTextFallback`: jika kutipan model tidak cocok dan teks ≤1000 karakter → seluruh teks user dipakai sebagai klaim (`claim.wholeTextFallback = true`); subject/time/location yang tidak valid jadi `null`; `searchQuery` tidak valid → pakai teks klaim. (d) `createClaimExtractor` punya opsi `wholeTextFallback` (default `false`), menormalisasi input sebelum dikirim, `maxOutputTokens` 4096, batas `timeoutMs` dinaikkan ke 30000. |
| `src/lib/analysis/claim-pipeline.mjs` | (a) Jika `search` (Fact Check) gagal dan `webSearch` ada → lanjut sebagai `no_candidates`. (b) Jika reservasi/pencarian web gagal tapi indeks punya hasil → pakai hasil indeks. (c) Catatan limitation untuk `wholeTextFallback`. (d) Clamp ke batas DB: summary ≤3000 (fallback teks jika kosong), reason ≤7900, limitations ≤7. |
| `src/lib/check-service.mjs` | `limitations.splice(8)` setelah catatan truncated (batas DB `complete_check` = 8). |
| `src/lib/analysis/evidence-comparison.mjs` | (a) Prompt: urutan kerja comparisons → reason → summary → verdict → limitations; bagian baru "Batas Pengetahuan dan Waktu" (hanya isi documents, pakai `today`, `trustedSource=false` hanya konteks). (b) Schema diurutkan ulang sama seperti prompt; limitations maks 6. (c) `prepareComparison` menambah `trustedSource` (dari `trusted-domains.mjs`) dan `publishedAt` per dokumen. (d) Validasi per item: kutipan tidak valid / `quoteSentenceId` tidak quotable / `quote:null` dengan relation non-unclear → item diturunkan jadi `unclear, coverage none, quote null` (bukan error). Dokumen yang dilewati model ditambahkan sebagai unclear. Jumlah comparisons 0 atau > dokumen tetap error. (e) summary/reason/limitations kepanjangan dipotong, bukan error. (f) `contents` berisi `today`; dokumen diurutkan trusted dulu dan dibuang dari belakang jika > 80.000 byte (sebelumnya langsung `input_too_large` di 48.000). (g) `maxOutputTokens` 8192, batas `timeoutMs` 45000, opsi `now` untuk test. |
| `src/lib/evidence/trusted-domains.mjs` (BARU) | `TRUSTED_DOMAINS`, `TRUSTED_SUFFIXES` (`go.id, ac.id, sch.id, mil.id, desa.id, edu, gov`), `isTrustedHost()`, `isTrustedUrl()`, `SEARCH_INCLUDE_DOMAINS` (format Tavily: root domain + `*.go.id`). **Daftar perlu review tim redaksi.** |

**Test yang diperkirakan GAGAL karena perilaku sengaja berubah** (perbarui ekspektasinya, jangan kembalikan perilaku lama):
- `tests/evidence-comparison.test.mjs` ±L31: `{ quote: null }` dengan relation supports kini diturunkan jadi unclear, bukan `invalid_comparison`.
- `tests/evidence-comparison.test.mjs` ±L81, L84, L86: `quoteSentenceId` tidak valid kini `status: "compared"` dengan item `relation: "unclear"`, `provenance: null`.
- `tests/web-evidence.test.mjs` ±L102 dan L107–108: perilaku Fact Check gagal / reservasi web gagal berubah (dan berubah lagi di T1 karena Fact Check dihapus).
- Test yang memeriksa `timeoutMs > 15000 → invalid_config` (jika ada) dan urutan key schema.

---

## 3. Rencana Kerja (berurutan)

### T1 — Full Tavily: hapus Google Fact Check dari alur
- `src/lib/analysis/claim-pipeline.mjs`: jadikan `search` **opsional**. Bila `webSearch` ada, alur = extract → webSearch → compare → assess. Hapus cabang `indexed` (fallback ke hasil Fact Check). Jika `webSearch` gagal → `{ status: "web_search_unavailable", stage: "retrieval", draft: null }`. Jika `no_candidates` → draft `unverified` (jalur yang sudah ada untuk tanpa dokumen; pastikan tidak memanggil `analyze` metadata Fact Check bila tidak ada sumber, atau buat draft unverified langsung dengan alasan "Belum ditemukan sumber yang membahas klaim ini").
- `src/lib/check-server.ts`: `enabled` tidak lagi mensyaratkan `FACTCHECK_SEARCH_ENABLED`/`GOOGLE_FACTCHECK_API_KEY`; syarat baru: `PUBLIC_CHECK_ENABLED`, `GEMINI_ANALYSIS_ENABLED`, `WEB_SEARCH_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `TAVILY_API_KEY`. Jangan kirim `search: searchFactCheckCandidates`. Ganti `policy` menjadi `"check-v4-tavily-wrapper"` (membatalkan cache lama, tidak mereset budget).
- `src/lib/analysis/server.ts` (`reviewTextForAdmin`): pakai pipeline yang sama dengan publik (Tavily + compare), hapus gate `FACTCHECK_SEARCH_ENABLED`. Pastikan `reserveWebSearch` tersedia untuk jalur admin (lihat `checkAdminRequest` di `check-server.ts`; bila admin analyze memakai `checkAdminRequest`, cukup itu).
- Biarkan file `google-fact-check.mjs` dan testnya tetap ada (tidak dipakai alur), kecuali tim memutuskan menghapus. `searchAndStoreReportCandidates` di `evidence/server.ts` boleh dibiarkan.
- `.env.example`: tandai `FACTCHECK_SEARCH_ENABLED`/`GOOGLE_FACTCHECK_API_KEY` sebagai tidak dipakai. **Jangan ubah `.env.local` pengguna.**

### T2 — Wiring server & ketahanan Gemini
- `src/lib/analysis/server.ts`:
  - `createClaimExtractor({ ..., wholeTextFallback: true, timeoutMs: 15000 })`.
  - `createEvidenceComparator({ ..., timeoutMs: 35000 })`.
  - `generate()`: `httpOptions.timeout` ikuti timeout pemanggil (mis. 35000). Tambah **retry 1x** hanya untuk status 429/500/502/503/504 dengan jeda 1–2 detik; jangan retry 400/401/403/404. Jangan log isi prompt/response.
  - Jika `finishReason === "MAX_TOKENS"` tetap log label tetap saja (sudah ada).
- Anggaran waktu: `maxDuration` route = 90 detik. Total ≈ extract 15s + Tavily (search 8s + extract 8s + loadArticle) + compare 35s (+retry hanya jika sisa waktu cukup). Jangan menaikkan melebihi ini tanpa mengukur.
- **Jangan** menambah `thinkingConfig` kecuali sudah diverifikasi parameter yang diterima `gemini-3.5-flash-lite` (parameter salah → 400). Cukup `maxOutputTokens` besar.

### T3 — Tavily: domain tepercaya dulu, lalu pelengkap
- `src/lib/evidence/tavily-search.mjs` di `createTavilySearch`:
  1. Panggilan 1: `include_domains: SEARCH_INCLUDE_DOMAINS` (maks 300 entri; cek panjang), `max_results: 5`, `search_depth: "basic"`.
  2. Jika hasil dengan isi (≥20 karakter) dari domain tepercaya < 2 → panggilan 2 tanpa `include_domains`, `max_results: 5`. Gabungkan, dedupe per URL, urutkan trusted dulu, ambil maks 5.
  3. `normalizeWebResults` saat ini memotong `slice(0, 3)` → naikkan ke 5; urutan `primary` diganti `isTrustedUrl`.
  4. Langkah `extract`/`loadArticle` saat ini hanya untuk 3 hasil → sesuaikan ke 5; batas Tavily extract `results.length <= 3` → `<= 5`.
- **Budget:** panggilan 2 menambah ±1 kredit Tavily per cek (disetujui sebagai rencana). Periksa `reserve_web_search` di migrasi (`0006_web_evidence.sql`/`0007`) — apakah satu reservasi = satu panggilan. Jika ya, reservasi kedua harus dilakukan sebelum panggilan 2 (teruskan callback dari pipeline) atau hitung sebagai 1 cek; **jangan mengubah migrasi cloud**, migrasi lokal baru hanya bila benar-benar perlu dan didokumentasikan.
- Test fixture `fetchImpl` di `tests/web-evidence.test.mjs` perlu dukung 2 panggilan.

### T4 — Gerbang server: hanya domain tepercaya yang dihitung
- `src/lib/analysis/automated-assessment.mjs`: pada kedua jalur (full wrapper dan legacy), sumber hanya masuk `eligible` jika `isTrustedUrl(source.url)`. Sumber lain tetap tampil tapi tidak menghitung ke syarat 2 grup. Bila tidak ada sumber tepercaya yang eligible → `unverified` dengan `insufficient_sources`.
- **Konsistensi dengan DB:** SQL `complete_check` (`supabase/migrations/0008_automated_assessment.sql` L44) menghitung grup dengan 2 label terakhir (`tempo.co.id` dan `kompas.co.id` = satu grup `co.id`). Fungsi `group()` di JS **harus tetap 2 label** agar tidak terjadi JS bilang valid → DB menolak → 503. Perbaikan grup `co.id/go.id/ac.id` butuh migrasi baru — catat sebagai follow-up, jangan dikerjakan di AI-04 tanpa persetujuan.
- Perhatikan `reason` assessment ≤1000 karakter (DB) — sudah di-`slice(0, 990)`.

### T5 — Jalur tanpa dokumen/compare gagal → tetap ada hasil `unverified`
- Bila Tavily `no_candidates` atau semua hasil hanya metadata (tanpa isi) → kembalikan draft `unverified` (summary/reason jelas, `analysisAvailable: false` atau sesuai kontrak `complete_check`), bukan 503. Periksa `buildAnalysisDocument` (`src/lib/reports/analysis-draft.mjs`) yang menerima status `draft_ready`/`no_evidence`.
- Bila `compare` gagal karena model (timeout/rate limit/JSON rusak setelah retry) → tetap 503 dengan log label (jujur, jangan mengarang hasil). Opsional: draft unverified "Analisis otomatis belum berhasil" — hanya jika kontrak DB mengizinkan `p_analysis=false`.

### T6 — Test
Tambahkan/ubah test (node test runner, `tests/*.test.mjs`):
1. `normalizeClaimText` dan ekstraksi klaim berawalan `- `, `• `, `1. `, dan kutip `“...”` → sukses.
2. Fallback seluruh teks: kutipan model tidak cocok, teks ≤1000 → `wholeTextFallback: true`; teks >1000 → `invalid_quote`.
3. Pipeline tanpa `search` (Tavily-only): sukses, `web_search_unavailable`, `no_candidates` → unverified.
4. Comparator: item kutipan rusak → unclear, item lain tetap; dokumen dilewati model → unclear; input besar → dokumen untrusted dibuang dulu.
5. `trusted-domains`: `kemdikbud.go.id`, `ugm.ac.id`, `news.detik.com` true; `blogspot.com`, `evil-go.id.com` false.
6. Tavily: panggilan 1 memakai `include_domains`; panggilan 2 hanya jika trusted < 2; hasil maks 5, trusted di depan.
7. Assessment: 2 sumber non-tepercaya yang mendukung → `unverified`; 2 grup tepercaya → `valid`; `tempo.co.id` + `kompas.co.id` → tetap `unverified` (konsisten DB).
8. Batas DB: limitations ≤8, summary tidak kosong, reason ≤8000.

### T7 — Verifikasi
```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run dev -- --port 43001
```
Uji manual di http://localhost:43001 (Teks berita):
- `- Sugiono disebut terpilih menjadi Wakil Presiden pada akhir November 2026.` (Politik) → harus ada hasil (kemungkinan besar `unverified`), **bukan** "Analisis belum berhasil".
- Klaim SMAN 7 Kota Malang (Pendidikan) → ada hasil, sumber tepercaya di atas.
- Pantau terminal: tidak boleh ada `cekfakta_check:extraction:invalid_quote` / `retrieval:evidence_unavailable`.

### T8 — Dokumen
- `docs/14_GEMINI_ANALYSIS.md`: alur Tavily-only, urutan schema, fallback, retry, trusted domains.
- `docs/05_API_CONTRACT.md`: perilaku error terbaru.
- `CHANGELOG.md`, baris AI-04 di `TASKS.md` (bukti: jumlah test, hasil command, hasil uji manual).

### T9 — Follow-up (JANGAN dikerjakan di AI-04, cukup catat di TASKS.md)
- Migrasi grup domain `co.id/go.id/ac.id/or.id` (JS + SQL bersamaan).
- Review daftar `TRUSTED_DOMAINS` oleh tim redaksi.
- Upgrade keamanan Next.js 16.4.3 (ada advisory).

---

## 4. Kriteria selesai (Definition of Done)
- [x] Alur publik & admin tidak memanggil Google Fact Check.
- [x] Input berbullet dan kutipan model meleset tidak lagi menghasilkan 503.
- [x] `valid/hoax` hanya muncul jika ≥2 grup domain **tepercaya** punya kutipan terverifikasi; selain itu `unverified`.
- [ ] lint, typecheck, test, build PASS; uji manual 2 klaim di atas menghasilkan hasil. *(lint, typecheck, 134 tests, dan build PASS; uji manual 2 klaim **BLOCKED** karena Docker Desktop / Supabase lokal belum aktif).*
- [x] TASKS.md AI-04 + CHANGELOG.md + docs diperbarui; tidak ada commit/push/deploy tanpa izin.

---

## 5. Laporan Sesi 1 (Gemini 4 Neon High — T1–T5)

_Selesai dilaksanakan pada 1 Desember 2026. Cakupan: langkah T1–T5 saja; `TASKS.md` baris `AI-04` tetap `IN_PROGRESS`; tidak ada perubahan `.env.local`, migrasi DB baru, deploy, atau commit/push._

### File yang Diubah per Langkah

- **T1 — Full Tavily (hapus Google Fact Check dari alur):**
  - `src/lib/analysis/claim-pipeline.mjs`: Jadikan `search` dan `analyze` opsional; ketika `webSearch` tersedia, lewati `search` sepenuhnya, hapus cabang fallback `indexed`, reservasi web search lalu panggil `webSearch`; bedakan `conflicting_evidence` vs kekurangan grup domain tepercaya pada catatan `reason`; tambahkan jalur langsung `unverified` untuk `no_candidates` (`status: "no_evidence"`, `analysisAvailable: false`) dan kandidat metadata-only tanpa dokumen (`status: "draft_ready"`, `analysisAvailable: false`) tanpa jatuh ke `analyze`. Cabang legacy tanpa `webSearch` dipertahankan untuk test isolasi yang masih menguji kontrak lama.
  - `src/lib/check-server.ts`: Hapus import/wiring `searchFactCheckCandidates` dan `analyzeClaimFromMetadata`; ubah syarat `enabled` menjadi `PUBLIC_CHECK_ENABLED`, `GEMINI_ANALYSIS_ENABLED`, `WEB_SEARCH_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `TAVILY_API_KEY`; ganti `policy` ke `"check-v4-tavily-wrapper"`.
  - `src/lib/analysis/server.ts`: Ganti wiring `reviewText` ke Tavily-only (`extractCandidateClaim`, `compareClaimWithEvidence`, `createTavilySearch` dengan `extractMissing: true` dan `loadArticle: retrieveSubmittedArticle`); perbarui `reviewTextForAdmin` untuk mengecek `WEB_SEARCH_ENABLED` dan `TAVILY_API_KEY` (bukan `FACTCHECK_SEARCH_ENABLED`) serta meneruskan `context`.
  - `.env.example`: Tandai `GOOGLE_FACTCHECK_API_KEY` dan `FACTCHECK_SEARCH_ENABLED` sebagai tidak lagi dipakai di alur cek publik maupun analisis admin (sejak AI-04: full Tavily).
- **T2 — Wiring server & ketahanan Gemini:**
  - `src/lib/analysis/server.ts`: Tambah factory `createGenerate(timeoutMs)` dengan `httpOptions.timeout` dinamis, **retry 1x** (jeda 1,5 detik yang menghormati `AbortSignal`) khusus untuk status `429, 500, 502, 503, 504` dan hanya jika sisa budget waktu `> 5000` ms (`> 1000` ms setelah jeda); tidak me-retry `400, 401, 403, 404` atau abort; tetap hanya mencatat label `finishReason` tanpa log prompt/response/key; tidak menambah `thinkingConfig`. Wiring `extractCandidateClaim` (`wholeTextFallback: true`, `timeoutMs: 15000`), `compareClaimWithEvidence` (`timeoutMs: 35000`), `analyzeClaimFromMetadata` (`generate: createGenerate(15000)`).
- **T3 — Tavily: domain tepercaya dulu, lalu pelengkap:**
  - `src/lib/evidence/tavily-search.mjs`: Impor `SEARCH_INCLUDE_DOMAINS` dan `isTrustedUrl` dari `trusted-domains.mjs`; naikkan `normalizeWebResults` ke maks 5 hasil dengan urutan `isTrustedUrl` di depan; implementasi `searchOnce` (timeout 8000 ms, `redirect: "error"`) untuk panggilan 1 (`include_domains: SEARCH_INCLUDE_DOMAINS.slice(0, 300)`, `max_results: 5`, `search_depth: "basic"`); jika hasil tepercaya ber-isi (`>= 20` karakter) `< 2`, jalankan panggilan 2 tanpa `include_domains` (`max_results: 5`, `search_depth: "basic"`, fallback ke hasil panggilan 1 bila panggilan 2 gagal selama panggilan 1 ada hasil); gabung, dedupe per URL publik yang dinormalisasi (mempertahankan entri yang memiliki `raw_content`), urutkan domain tepercaya di depan, ambil maks 5; sesuaikan `extractMissing` (batas respons `<= 5`) dan `loadArticle` untuk memproses hingga 5 hasil.
- **T4 — Gerbang server: hanya domain tepercaya yang dihitung:**
  - `src/lib/analysis/automated-assessment.mjs`: Impor `isTrustedUrl`; pertahankan fungsi `group()` 2 label agar konsisten persis dengan SQL `complete_check` (`supabase/migrations/0008_automated_assessment.sql` L44); pada jalur **full wrapper**, hanya sumber dengan `isTrustedUrl(source.url)` dan kecocokan penuh `excerpt`/`quoteSpan`/`documentHash` yang dihitung ke `eligible` atau `opposite`, mendeteksi `conflicting_evidence` antar sumber tepercaya, dan memblokir `valid`/`hoax` jika grup domain tepercaya `< 2` (`insufficient_sources`); pada jalur **legacy**, abaikan sumber non-tepercaya dari perhitungan `eligible`/`relevant` dan kembalikan `insufficient_sources` bila tidak ada sumber tepercaya.
- **T5 — Jalur tanpa dokumen / compare gagal → tetap hasil `unverified` atau 503 jujur:**
  - Diverifikasi lintas `src/lib/analysis/claim-pipeline.mjs`, `src/lib/reports/analysis-draft.mjs`, `src/lib/check-service.mjs`, `src/lib/check-result.mjs`, dan `supabase/migrations/0008_automated_assessment.sql` (tidak ada perubahan kode tambahan yang diperlukan setelah implementasi T1): jalur `no_candidates` (`no_evidence`) dan metadata-only (`draft_ready`) menghasilkan draft `unverified` dengan `analysisAvailable: false`, `summary` 1–3000 karakter, `reason` 1–7900 karakter, `limitations <= 7`, lolos `buildAnalysisDocument`, `complete_check` (`p_analysis = false`), dan `parseCheckResult`; kegagalan `compare` mengembalikan `{ status: compared.status, stage: "comparison", draft: null }`, mencatat label tetap di `check-server.ts`, melepas lease via `fail_check`, dan memberi HTTP 503 jujur.

### Keputusan Teknis Penting

1. **Reservasi budget Tavily panggilan ke-2:** Tidak menambah migrasi DB baru dan tidak mengubah DB cloud. `public.reserve_web_search` pada `0007_web_credit_budget.sql` (dan diuji di `tests/check-pipeline-db.test.mjs`) mengikat tepat satu token per lease (`job.web_search_token is not distinct from p_token then return false`), sehingga pemanggilan kedua dalam satu cek akan ditolak. Oleh karena itu, panggilan 1 (domain tepercaya), panggilan 2 kondisional (pelengkap bila hasil tepercaya ber-isi `< 2`), dan `extractMissing` opsional berjalan di bawah satu reservasi `reserve_web_search` per cek (biaya terburuk 3 kredit basic/cek, atau 2 kredit bila panggilan 1 sudah cukup; pada batas harian 10 cek web/hari = maks 30 kredit/hari). Jika tim ingin akuntansi kredit terpisah per panggilan Tavily di DB, catat sebagai follow-up migrasi terpisah.
2. **Penanganan konflik bukti di full wrapper:** Sebelumnya jalur full wrapper di `automated-assessment.mjs` hanya mengumpulkan sumber yang sesuai `targetRelation` sehingga pertentangan antar sumber tepercaya bisa terlewat. Kini sumber tepercaya yang berlawanan (`opposite`) juga divalidasi kutipan/hash/span-nya dan memaksa `unverified` (`conflicting_evidence`).
3. **Kegagalan `compare` tetap 503 jujur:** Bila model comparator gagal setelah retry 1x (timeout, 429/5xx berulang, atau JSON rusak), alur tetap melepaskan lease dan mengembalikan 503 (`analysis_unavailable`) dengan log label tetap, tanpa mengarang draft `unverified` palsu.

### Hasil Command Persis

Setiap langkah T1–T5 menjalankan `npm.cmd run typecheck` dan `npm.cmd test`:
- **T1:** `npm.cmd run typecheck` PASS (exit 0); `npm.cmd test` — 125 tests: 121 pass, 4 fail (exit 1).
- **T2:** `npm.cmd run typecheck` PASS (exit 0); `npm.cmd test` — 125 tests: 121 pass, 4 fail (exit 1).
- **T3:** `npm.cmd run typecheck` PASS (exit 0); `npm.cmd test` — 125 tests: 119 pass, 6 fail (exit 1; tambahan 2 fail di `tests/web-evidence.test.mjs` karena perubahan `max_results: 5` dan 2 panggilan Tavily).
- **T4:** `npm.cmd run typecheck` PASS (exit 0); `npm.cmd test` — 125 tests: 116 pass, 9 fail (exit 1; tambahan 3 fail di `tests/automated-assessment.test.mjs` karena `example.org`/`example.net` tidak lagi lolos gerbang domain tepercaya).
- **T5 (final Sesi 1):**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS (exit 0, 0 error)**.
  - `npm.cmd test` (`node --test tests/*.test.mjs`): **125 tests, 116 pass, 9 fail** (seluruh test SQL/DB `check-pipeline-db.test.mjs`, `claim-extraction.test.mjs`, `check-service.test.mjs`, `admin-*`, `public-reports`, `article-ingestion`, `source-repository` PASS).

### Test yang Masih Gagal (9 test — untuk diperbarui di Sesi 2 / T6)

1. `tests/automated-assessment.test.mjs:17` — *full matching quoted evidence produces provisional valid; refuting evidence produces provisional hoax*: gagal karena fixture memakai `example.org` & `example.net` yang bukan domain tepercaya (kini menghasilkan `unverified` sesuai T4).
2. `tests/automated-assessment.test.mjs:29` — *conflicting same-context evidence blocks both factual labels*: gagal karena fixture memakai `example.org`, `example.net`, `example.com` (kini `insufficient_sources`, bukan `conflicting_evidence`).
3. `tests/automated-assessment.test.mjs:49` — *persistence recomputes assessment but keeps the editorial report unverified/draft*: gagal karena fixture memakai `example.org` & `example.net` sehingga `buildAnalysisDocument` menghitung ulang `assessment.verdict` menjadi `unverified`, bukan `valid`.
4. `tests/evidence-comparison.test.mjs:24` — *reject invented/wrong-source/clipped quotes, unknown IDs and omitted or duplicated sources*: gagal karena `validateComparisons` kini menurunkan kutipan tidak valid (mis. `quote` salah/terpotong) menjadi `unclear` alih-alih melempar exception.
5. `tests/evidence-comparison.test.mjs:28` — *unclear can lack a quote; a claimed relation cannot; extra verdict/publish fields rejected*: gagal karena `{ quote: null }` dengan `relation: "supports"` kini diturunkan menjadi `unclear` (bukan melempar `invalid_comparison`).
6. `tests/evidence-comparison.test.mjs:75` — *sentence IDs resolve to the original whole sentence; fabricated, duplicate or non-quotable selections fail*: gagal karena `quoteSentenceId` invalid/duplikat/non-quotable kini menghasilkan `status: "compared"` dengan item diturunkan ke `unclear` alih-alih `invalid_quote`.
7. `tests/web-evidence.test.mjs:33` — *web provider uses fixed endpoint/basic one-credit options and content, not snippets*: gagal karena test masih menegaskan `max_results === 3` dan `calls === 1` (sekarang `max_results: 5` dengan `include_domains` + panggilan ke-2 saat hasil tepercaya ber-isi `< 2`).
8. `tests/web-evidence.test.mjs:48` — *optional extraction is one fixed-endpoint basic batch; only requested public URLs are accepted*: gagal karena URL fixture `example.org` bukan domain tepercaya, sehingga terjadi 2 panggilan `/search` sebelum `/extract` (bukan 1 `/search` lalu `/extract`).
9. `tests/web-evidence.test.mjs:91` — *fallback requires reservation, compares full content and preserves negation/quotes as unverified draft*: gagal di baris 108 karena `search` yang mengembalikan `"unavailable"` tidak lagi menggagalkan alur saat `webSearch` tersedia (pipeline full Tavily tetap `draft_ready`).

### Hal yang Blocked

- Tidak ada blocker teknis pada lingkup T1–T5. (`npm.cmd run lint`, `npm.cmd run build`, pembaruan test T6, uji manual dev server T7, pembaruan docs/CHANGELOG T8, dan pencatatan follow-up T9 sengaja belum dijalankan karena merupakan cakupan Sesi 2).

## 6. Laporan Sesi 2 (Gemini 4 Neon Medium — T6–T9)

_Dilaksanakan pada 1 Desember 2026. Tidak ada perubahan logika produksi, tidak ada perubahan `.env.local`, tidak ada perubahan DB cloud/lokal, dan tidak ada commit/push/deploy._

### Perubahan per Langkah

- **T6 — Pembaruan & Penambahan Test:**
  - `tests/claim-extraction.test.mjs`: Mengimpor `normalizeClaimText`; menambah test normalisasi bullet/penomoran (`- `, `• `, `1. `) dan kutip `“...”`, serta menguji `wholeTextFallback: true` (sukses rescue teks `<= 1000` karakter dengan fallback konteks/query dan tetap menolak `invalid_quote` untuk `> 1000` karakter).
  - `tests/trusted-domains.test.mjs` (BARU): Menguji `isTrustedHost`, `isTrustedUrl` (`kemdikbud.go.id`, `ugm.ac.id`, `news.detik.com`, `turnbackhoax.id`, `who.int` bernilai `true`; `blogspot.com`, `evil-go.id.com`, `kompas.com.evil.org`, `example.org`, string kosong, URL invalid bernilai `false`), serta batas `SEARCH_INCLUDE_DOMAINS.length <= 300`.
  - `tests/evidence-comparison.test.mjs`: Memperbarui 3 test ekspektasi lama (kutipan karangan/terpotong, `quote: null` pada non-unclear, dan `quoteSentenceId` invalid/duplikat/non-quotable kini diturunkan menjadi `unclear` alih-alih gagal), serta menambah test multi-dokumen (hanya dokumen rusak yang turun menjadi `unclear`), dokumen yang dilewati model ditambahkan sebagai `unclear`, dan pemangkasan input `> 80.000` byte yang membuang dokumen non-tepercaya terlebih dahulu.
  - `tests/automated-assessment.test.mjs`: Memperbarui 3 test ekspektasi lama agar memakai domain tepercaya (`kompas.com`, `tempo.co`, `antaranews.com`) menggantikan `example.org`/`example.net`, serta menambah test yang memastikan 2 sumber non-tepercaya tetap `unverified` (`insufficient_sources`), 2 grup domain tepercaya di full wrapper menghasilkan `valid`, dan domain `.co.id` (`republika.co.id` + `katadata.co.id` serta `tempo.co.id` + `kompas.co.id`) tetap `unverified` demi konsistensi dengan pengelompokan 2 label SQL `complete_check`.
  - `tests/web-evidence.test.mjs`: Memperbarui 3 test ekspektasi lama (`max_results: 5`, `include_domains` pada panggilan pertama, 2 panggilan `/search` sebelum `/extract` untuk fixture non-tepercaya, serta kegagalan `webSearch` menghasilkan `web_search_unavailable`), dan menambah test panggilan ke-2 kondisional Tavily + pengurutan trusted + batas 5 hasil, alur pipeline Tavily-only tanpa `search`, serta batas DB (`summary` tidak kosong `<= 3000`, `reason <= 8000`, `limitations <= 7` di pipeline dan `<= 8` di `check-service` saat `truncated: true`).
- **T8 — Pembaruan Dokumentasi:**
  - `docs/14_GEMINI_ANALYSIS.md`: Menambahkan ringkasan pembaruan AI-04 (alur Tavily-only, `normalizeClaimText` + `wholeTextFallback`, schema comparator & batas 80 KB, downgrade per item ke `unclear`, retry 1x Gemini, dan gerbang `trusted-domains.mjs`).
  - `docs/05_API_CONTRACT.md`: Menambahkan ringkasan perilaku terbaru AI-04 dan pembaruan daftar kode error (`no_factual_claim`, `web_search_unavailable`, `analysis_unavailable`).
  - `CHANGELOG.md`: Menambahkan entri `## AI-04 — Full wrapper Tavily-only yang tahan error`.
- **T9 — Follow-up & Status:**
  - `TASKS.md`: Menjaga status `AI-04` tetap `IN_PROGRESS` (karena uji manual 2 klaim di T7 belum dapat diselesaikan akibat Docker Desktop/Supabase lokal mati), mencatat bukti verifikasi otomatis terbaru, serta mencatat seluruh item follow-up T9 (`co.id/go.id/ac.id/or.id` migrasi JS+SQL, review `TRUSTED_DOMAINS` oleh redaksi, upgrade keamanan Next.js `16.4.3`, dan opsi akuntansi kredit Tavily per panggilan).

### Hasil Command Persis

- `npm.cmd test` (`node --test tests/*.test.mjs`): **PASS (exit 0) — 134 tests, 134 pass, 0 fail** (seluruh unit test + PGlite SQL tests lulus).
- `npm.cmd run typecheck` (`tsc --noEmit`): **PASS (exit 0, 0 error)**.
- `npm.cmd run lint` (`eslint .`): **PASS (exit 0, 0 error/warning)**.
- `npm.cmd run build` (`next build`):
  - Eksekusi 1 berhenti pada `SecurityFatalError` (advisory keamanan Next.js `16.4.3`, exit 1).
  - Eksekusi 2 (`npm.cmd run build` ulang sesuai petunjuk): **PASS (exit 0)** seluruh route statis dan dinamis terbangun.
- Pemeriksaan Docker & Supabase lokal sebelum uji manual:
  - `Test-NetConnection 127.0.0.1:54321` dan `43001`: `TcpTestSucceeded: False`.
  - `wsl -l -v`: distro `docker-desktop` berstatus `Stopped`.
  - Setelah menjalankan `Docker Desktop.exe` (`com.docker.backend.exe` diluncurkan) dan menunggu 20 detik, `docker ps -a` dan `npx supabase status` tetap gagal terhubung ke `//./pipe/dockerDesktopLinuxEngine` (`exit 1`).

### Hal yang Blocked

- **T7 — Uji manual 2 klaim di `http://localhost:43001` (`npm.cmd run dev -- --port 43001`):** **BLOCKED** karena Docker Desktop / Supabase lokal (`http://127.0.0.1:54321`) sedang mati dan daemon Docker tidak berhasil aktif dari sesi terminal agen. Karena itu, status `AI-04` di `TASKS.md` belum diubah menjadi `DONE`.

### Langkah Berikutnya

1. Nyalakan Docker Desktop secara manual hingga engine aktif, lalu jalankan `npx supabase start` (tanpa `db reset`).
2. Jalankan `npm.cmd run dev -- --port 43001` dan lakukan uji manual 2 klaim (Politik: `- Sugiono disebut terpilih menjadi Wakil Presiden pada akhir November 2026.`, Pendidikan: klaim SMAN 7 Kota Malang) untuk memastikan keduanya memberi hasil tanpa `invalid_quote` / `evidence_unavailable`.
3. Setelah uji manual lulus, ubah status `AI-04` di `TASKS.md` menjadi `DONE`.
4. Pertimbangkan menjalankan upgrade keamanan Next.js (`16.4.3` memiliki advisory keamanan yang muncul saat `next build`).
