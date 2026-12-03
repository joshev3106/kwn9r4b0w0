# Audit Orkestrasi AI-04 (Full Wrapper Tavily-Only) & Multi-API-Key Failover Gemini

- **Repositori:** Detect-In / CekFakta (`d:\ProjectWeb\02_CEKFAKTA_AGENTIC_WORKSPACE`)
- **Tanggal Audit:** 2 Desember 2026
- **Mode Audit:** Read-only terhadap kode aplikasi, test, konfigurasi, dan database (hanya membuat `AUDIT_ORCHESTRATION.md`)
- **Verifikasi yang Dijalankan Langsung:**
  - `npm.cmd run lint` (`eslint .`): **PASS (exit 0, 0 error, 0 warning)**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS (exit 0, 0 error)**
  - `npm.cmd test` (`node --test tests/*.test.mjs`): **PASS (exit 0) — 141 tests, 141 pass, 0 fail** (`10.7s`)
  - `npm.cmd run build`: tidak dijalankan ulang agar tidak menulis artefak `.next` pada mode read-only (terakhir dilaporkan PASS pada Next.js `16.4.6` di `fallback_plan.md:75`).
  - Uji live eksternal (T7 ke Supabase lokal/staging + Tavily live + Gemini live): **BELUM TERLAKSANA / BLOCKED** pada audit ini.

---

## 1. Ringkasan Eksekutif & Tabel Skor

Orkestrasi AI-04 + `fallback_plan.md` memiliki fondasi infrastruktur yang cukup solid pada isolasi SSRF, lease DB atomik, pemilihan kutipan berbasis `quoteSentenceId` + verifikasi span/hash, serta struktur multi-key failover Gemini. **Namun, terdapat satu blocker P0 yang fatal pada gerbang integritas fakta (`automated-assessment.mjs:28-63`) dan sejumlah risiko P1 produksi yang membuat pipeline ini belum aman untuk live launch.**

Secara spesifik, jalur **full wrapper** di `src/lib/analysis/automated-assessment.mjs:28-63` — yang menerima **100% request produksi** karena `evidence-comparison.mjs:167` mewajibkan `verdict` — mem-bypass seluruh gerbang konteks (`actor`, `time`, `location`, `event`), `coverage === "full"`, tahun (`years`), kuantitas (`quantities`), serta **fail-open terhadap `evidenceId` palsu/duplikat** (`L39`), lalu langsung meloloskan `comparison.verdict` dari model. Ini melanggar aturan non-negotiable di `AGENTS.md` dan `docs/03_VALIDATION_POLICY.md:8`.

### Tabel Skor

| No | Aspek Evaluasi | Skor (1–10) | Ringkasan Penilaian Objektif |
|---:|---|---:|---|
| 1 | **Kesesuaian Arsitektur & Orkestrasi End-to-End** | **6.0 / 10** | Pemisahan lapisan (`route` → `check-service` → `claim-pipeline` → `complete_check`) dan penghapusan Google Fact Check bersih; namun ada cacat urutan 2-pass Tavily (Call 2 terbuang sebelum `extractMissing`/`loadArticle`), mismatch budget DB (`jobs-day=20` vs `web-search-day=10 cek`), starvasi kuota admin oleh trafik publik, `loadArticle` menimpa `published_date`, dead code `reviewTextForAdmin`, dan double 32 KB check pasca-ekspansi kutipan. |
| 2 | **Ketahanan Error & Anggaran Waktu (Latency / Timeout Budget)** | **5.5 / 10** | Worst-case total HTTP **90s (teks, margin 0ms; 91s bila `fail_check`)** dan **98s (URL)** vs `maxDuration = 90s` & client timeout `95s` (`check-form.tsx:57`); pasca-lease **84s (teks)** / **92s (URL)** vs DB `lease_until = 90s`. Tidak ada global deadline maupun propagasi `request.signal` antar tahap. |
| 3 | **Kualitas Failover Multi-API-Key (`gemini-keys.mjs` & `server.ts`)** | **6.0 / 10** | Parsing/dedup 3 key, shared cooldown lintas `extract → compare`, penanganan 429/401/403/5xx/400/404, dan log bebas secret di `server.ts:22` baik; tetapi cooldown in-memory tidak terbagi antar instance Vercel, regresi 0-retry ketika hanya tersisa 1 ready key dari 3 key, bug `throw undefined` pada `AbortSignal` pre-aborted, cooldown tidak dibersihkan (`state.delete`) saat probe sukses, `earliest` dapat memilih key `401` dibanding `429`, error jaringan non-HTTP tidak ditangani, dan `error.message` mentah bocor di `check-service.mjs:97` & `route.ts:34`. |
| 4 | **Evidence-Based Integrity & Anti-Hallucination Gate** | **3.5 / 10** | **BLOCKER P0:** Jalur full wrapper (`automated-assessment.mjs:28-63`) mem-bypass `context`, `coverage === "full"`, `years`, `quantities`, serta fail-open pada `evidenceId` palsu/duplikat (`L39` vs `L71`), dan langsung mengembalikan `comparison.verdict`. Selain itu, URL karangan lolos di `summary`/`reason`/`limitations`, SQL `complete_check` tidak memverifikasi `isTrustedUrl`, dan `TRUSTED_SUFFIXES` (`sch.id`/`desa.id`/`ac.id`) terlalu longgar. |
| 5 | **Kualitas & Cakupan Test** | **6.0 / 10** | 141/141 unit/SQL test + lint + typecheck lulus cepat (10.7s). Namun **0 test negatif** untuk jalur full wrapper di `tests/automated-assessment.test.mjs`, banyak blind spot di `tests/gemini-key-failover.test.mjs` (`server.ts`, `401`, expiry 5m, `5xx` multi-key, single-key `429`, pre-aborted, `1 ready of 3`, probe success), dan uji live T7 + validasi wildcard `*.go.id` Tavily masih BLOCKED. |
| 6 | **Kesiapan Produksi / Deploy (Vercel + Supabase Cloud)** | **4.5 / 10** | **Belum Siap** — blocker P0 pelanggaran aturan keras `AGENTS.md`, ditambah P1 kritis (uji live T7 belum lulus, latency URL >90s + ketergantungan Vercel Pro untuk `maxDuration=90`, kebocoran pesan exception ke log, URL karangan lolos comparator, pemborosan Call 2 Tavily, starvasi budget admin). |
| — | **Skor Keseluruhan** | **5.3 / 10** | **Vonis Kesiapan Deploy: Belum Siap** |

---

## 2. Evaluasi Mendalam per Aspek

### Aspek 1 — Kesesuaian Arsitektur & Orkestrasi End-to-End (`6.0 / 10`)

Alur utama produksi berjalan melalui:
`POST /api/check` (`src/app/api/check/route.ts:11-38`) atau `POST /api/admin/reports/analyze` (`src/app/api/admin/reports/analyze/route.ts:7-23`) → `checkRequest` / `checkAdminRequest` (`src/lib/check-server.ts:39-40`) → `createCheckService` (`src/lib/check-service.mjs:45-104`) → `reserve_check` → (`retrieveArticle` bila URL) → `createClaimReviewPipeline` (`src/lib/analysis/claim-pipeline.mjs:26-126`: `extract` → `reserve_web_search` → `webSearch` → `compare` → `assessEvidence`) → `buildAnalysisDocument` → `complete_check` (`supabase/migrations/0008_automated_assessment.sql:19-67`).

**Celah kontrak, mismatch DB, dan redundansi yang ditemukan:**
1. **Urutan 2-pass Tavily terbalik secara logis (`src/lib/evidence/tavily-search.mjs:130-161`):** Call 2 dipicu berdasarkan `trustedWithContent.size < 2` **sebelum** `extractMissing` (`L163`) dan `loadArticle` (`L178`), lalu `merged` menyortir trusted-first dan `.slice(0, 5)` sehingga hasil Call 2 dapat langsung dibuang 100% setelah membakar kredit dan waktu.
2. **Mismatch budget DB & starvasi kuota admin (`0005_check_pipeline.sql:65-70`, `0007_web_credit_budget.sql:12`, `check-server.ts:36-40`, `analyze/route.ts:17`):**
   - `reserve_check` mengizinkan 20 `jobs-day` (dan masih memotong bucket yatim `factcheck-day`), sementara `reserve_web_search` membatasi `web-search-day` ke 20 unit @ 2 unit/call = **10 cek/hari**. Cek ke-11 s.d. ke-20 selalu membakar kuota Gemini `extract` dulu lalu gagal `503 web_search_unavailable`.
   - 1 cek AI-04 bisa menghabiskan hingga **3 kredit Tavily** (Call 1 + Call 2 + `/extract`), sehingga DB under-count hingga 50% (10 cek = hingga 30 kredit aktual).
   - Admin `/api/admin/reports/analyze` memakai `scope` (`public-v1`) yang sama sehingga trafik publik dapat mengunci admin di `503`.
3. **Kontrak ukuran 32 KB dievaluasi dua kali pasca-ekspansi kutipan (`evidence-comparison.mjs:64,115,131`):** `resolveSentenceSelections` mengecek `<= 32000` byte pada JSON mentah model (dengan `quoteSentenceId` integer), lalu mengekspansi menjadi string `quote` penuh dan memanggil `validateComparisons` yang kembali mengecek `Buffer.byteLength(raw) > 32000`.
4. **Dead code dan kontrak rawan:** `reviewTextForAdmin` (`src/lib/analysis/server.ts:75-80`) dan `analyzeClaimFromMetadata` (`L42-46`) tidak dipanggil oleh route mana pun; `reviewTextForAdmin` bahkan pasti gagal `web_search_unavailable` jika dipanggil tanpa `{ reserveWebSearch }` (`claim-pipeline.mjs:32`).
5. **Batas tipe DB & UTF-16:** `automated-assessment.mjs:59` memotong `reason` `.slice(0, 990)` (UTF-16 code units), sementara `0008_automated_assessment.sql:29` mengecek `char_length(...) between 1 and 1000` (Unicode code points) — memotong di tengah surrogate pair dapat menghasilkan JSON/UTF-8 cacat. Hal serupa berlaku pada batas panjang kalimat `20` unit di `evidence-comparison.mjs:109` vs `char_length(excerpt) between 20 and 1000` di `0006_web_evidence.sql:25`.

### Aspek 2 — Ketahanan Error & Anggaran Waktu / Latency Budget (`5.5 / 10`)

Semua batas waktu yang terpasang di kode saat ini:

| Tahap | File:Baris | Timeout / Durasi | Berjalan Di Dalam DB Lease (`90s`)? |
|---|---|---:|---|
| Read bounded JSON | `src/lib/bounded-json.mjs:4` | **5s** | Tidak (pra-lease) |
| RPC `reserve_check` | `src/lib/check-service.mjs:58` | ~1s | Titik mulai lease (`0005:75`) |
| `retrieveSubmittedArticle` (jika URL) | `src/lib/ingestion/safe-article-fetch.mjs:68` | **8s** | Ya |
| `extractCandidateClaim` (termasuk failover 3 key) | `src/lib/analysis/server.ts:51` | **15s** | Ya |
| RPC `reserve_web_search` | `src/lib/check-service.mjs:84` | ~1s | Ya |
| Tavily Call 1 (`include_domains`) | `src/lib/evidence/tavily-search.mjs:103,127` | **8s** | Ya |
| Tavily Call 2 (kondisional) | `src/lib/evidence/tavily-search.mjs:103,140` | **8s** | Ya |
| Tavily `/extract` (`extractMissing`) | `src/lib/evidence/tavily-search.mjs:168` | **8s** | Ya |
| `loadArticle` fallback (`Promise.all`) | `src/lib/evidence/tavily-search.mjs:178-187` | **8s** | Ya |
| `compareClaimWithEvidence` (termasuk failover 3 key) | `src/lib/analysis/server.ts:60` | **35s** | Ya |
| RPC `complete_check` / `fail_check` | `src/lib/check-service.mjs:92,99` | ~1s | Ya |

**Perhitungan Worst-Case:**
- **Total HTTP (dibanding `maxDuration = 90s` di `route.ts:8` & `analyze/route.ts:5`, serta client timeout `95s` di `check-form.tsx:57`):**
  - Input **Teks**: `5 + 1 + 15 + 1 + 8 + 8 + 8 + 8 + 35 + 1 =` **90s** (**margin 0 ms**; menjadi **91s** bila `compare` timeout lalu memanggil `fail_check`).
  - Input **URL**: `90 + 8 =` **98s** (**melebihi `maxDuration = 90s` sebesar 8s** dan **melebihi client timeout `95s` sebesar 3s**).
- **Total Pasca-Lease (dibanding DB `lease_until = 90s` di `0005_check_pipeline.sql:75`):**
  - Input **Teks**: **84s** (margin 6s).
  - Input **URL**: **92s** (**melebihi DB lease 90s sebesar 2s**, memicu `errcode = '40001'` *Lease sudah tidak berlaku* di `0005_check_pipeline.sql:92-93` dan menggagalkan seluruh kerja yang sudah selesai).

**Catatan positif & celah sinyal:**
- Failover 3 key Gemini **tidak** melipatgandakan timeout 3× karena `gemini-keys.mjs:91-95` menghitung `remaining = timeoutMs - (now() - startedAt)` dalam budget `15s` / `35s`.
- **Celah:** Tidak ada **global request deadline** lintas tahap dan `request.signal` dari Next.js tidak pernah diteruskan ke `checkRequest` → `claim-pipeline` → `extract` / `webSearch` / `compare`. Jika klien memutus koneksi atau Vercel memutus di 90s (atau ≤60s pada plan Vercel Hobby), pekerjaan server tidak langsung di-abort. Selain itu, `Promise.race` pada `claim-extraction.mjs:114-120` dan `evidence-comparison.mjs:179-182` mengandalkan `controller.abort()` untuk menghentikan `generate()`, namun SDK `@google/genai` atau `tavily-search.mjs:168` (`AbortSignal.timeout(8000)`) tidak terikat ke satu deadline induk.

### Aspek 3 — Kualitas Failover Multi-API-Key (`gemini-keys.mjs` & `server.ts`) (`6.0 / 10`)

- **Pemilihan & Deduplikasi Key (`gemini-keys.mjs:5-17,69-86`):** `parseGeminiKeys` membaca `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, men-trim, membuang string kosong, dan deduplikasi sambil menjaga urutan `1 → 2 → 3`. Key yang tidak sedang cooldown dipilih lebih dulu.
- **Cooldown In-Memory di Serverless (`server.ts:14`):** `sharedKeyCooldowns` adalah `Map` per proses Node. Di long-running server, state ini efektif berbagi cooldown lintas `extract → compare` dan lintas request. Di **Vercel serverless**, state berbagi lintas `extract → compare` di dalam request yang sama dan pada warm reuse, tetapi **tidak terbagi antar instance paralel atau pasca cold start** — beberapa instance baru tetap akan menabrak Key 1 dulu sebelum cooldown masing-masing terisi.
- **Penanganan Status Error (`gemini-keys.mjs:1-2,100-125`):**
  - `429` → cooldown 60s, pindah ke key berikutnya.
  - `401`/`403` → cooldown 5 menit (`300000 ms`), pindah ke key berikutnya.
  - `500`/`502`/`503`/`504` → pindah ke key berikutnya tanpa cooldown.
  - `400`/`404` → stop segera tanpa failover.
  - **Celah 1 (`L115`):** Retry 1x (jeda 1,5s) hanya aktif jika `keys.length === 1`. Bila ada 3 key dan 2 key sedang cooldown (`candidates.length === 1`), key terakhir yang terkena `503` transient mendapat **0 retry**.
  - **Celah 2 (`L104`):** Error jaringan non-HTTP (`status === undefined`, mis. `ECONNRESET` atau `fetch failed`) tidak masuk `FAILOVER_STATUSES`, sehingga langsung gagal tanpa pindah key atau retry.
  - **Celah 3 (`L88,92-94`):** Bila `signal` sudah berstatus `aborted` sebelum loop dimulai, `lastError` masih `undefined` → `throw lastError` melempar `undefined` (bukan `Error`), merusak penanganan `instanceof Error` / `modelErrorStatus` (`claim-extraction.mjs:123`, `evidence-comparison.mjs:192`).
- **Edge Case All-Cooldown (`L75-86,97`):**
  - Memilih 1 key dengan timestamp cooldown paling awal (`earliest`), namun saat probe `earliest` **berhasil** (`L97`), `state.delete(idx)` tidak pernah dipanggil — key tetap dianggap cooldown pada panggilan berikutnya sampai timer habis.
  - Selain itu, `L76-85` membandingkan timestamp mentah sehingga key `401/403` (revoked) yang sisa cooldown-nya tinggal lebih kecil dari key `429` akan diprobe lebih dulu daripada key `429`.
- **Keamanan Secret & Logging:** `server.ts:1,22` aman (`server-only`, log hanya `cekfakta_check:gemini:failover_${fromIndex}_to_${toIndex}`). **Namun**, `check-service.mjs:97` (`console.warn("cekfakta_check_service_error:", error instanceof Error ? error.message : error)`) dan `src/app/api/check/route.ts:34` (`${error instanceof Error ? error.message : String(error)}`) mencetak pesan exception mentah ke log server (terlihat langsung saat `npm.cmd test` mencetak `PRIVATE_ERROR`).

### Aspek 4 — Evidence-Based Integrity & Anti-Hallucination Gate (`3.5 / 10`)

- **Pelanggaran Aturan Keras `AGENTS.md` (P0-1):**
  `evidence-comparison.mjs:167` mewajibkan `verdict` pada schema JSON output model (`required: ["comparisons", "reason", "summary", "verdict", "limitations"]`). Akibatnya, setiap output comparator selalu masuk ke cabang **full wrapper** di `automated-assessment.mjs:28-63` — cabang legacy (`L65-96`) praktis tidak pernah tersentuh di alur Tavily produksi.
  Pada cabang full wrapper (`L28-63`), gerbang server:
  1. **Tidak mengecek `item.context`** (`actor`, `time`, `location`, `event` — nilai `"differs"` maupun `"unknown"` tetap lolos).
  2. **Tidak mengecek `item.coverage === "full"`** (`"partial"` diterima di `L42`).
  3. **Tidak mengecek tahun** (`years(claim)` vs dokumen/kutipan).
  4. **Tidak mengecek kuantitas** (`quantities(claim)` vs kutipan).
  5. **Fail-open terhadap `evidenceId` palsu atau duplikat** (`L39: if (!source || seen.has(item.evidenceId)) continue;`, berbeda dengan legacy `L71` yang langsung `return outcome("unverified", "partial_context")`).
  6. **Langsung mengembalikan `comparison.verdict`** (`L60`), bertentangan dengan JSDoc di `L22` (*"model verdict/confidence is ignored"*).
- **Ketahanan Prompt Injection:**
  Meskipun `SYSTEM` di `claim-extraction.mjs:7` dan `evidence-comparison.mjs:9-10` melabeli teks sebagai `DATA TIDAK TEPERCAYA`, prompt injection pada teks input atau artikel hasil Tavily dapat memanipulasi model comparator untuk mengembalikan `verdict: "valid"` atau `"hoax"` meski `coverage: "partial"` atau `context: "differs"`, dan gerbang P0-1 akan langsung meloloskannya sebagai **`Valid`** / **`Hoaks`**. Selain itu, tidak ada filter URL di narasi `summary`/`reason`/`limitations` (`evidence-comparison.mjs:75-77`).
- **Konsistensi `group()` JS vs SQL `complete_check` & Trust Boundary:**
  - `automated-assessment.mjs:17` (`hostname.split(".").slice(-2).join(".")`) dan `supabase/migrations/0008_automated_assessment.sql:44` (`substring(lower(item->>'source_domain') from '([^.]+\.[^.]+)$')`) konsisten memakai pengelompokan 2-label.
  - Konsistensi 2-label ini menimbulkan masalah operasional di Indonesia: seluruh `.go.id` (`kemdikbud.go.id` + `kemenkes.go.id`), `.ac.id` (`ugm.ac.id` + `ui.ac.id`), dan `.co.id` (`republika.co.id` + `katadata.co.id`) dianggap 1 grup → *false* `unverified` (sudah tercatat di T9).
  - SQL `complete_check` (`0008:43-54`) **tidak** memeriksa daftar `TRUSTED_DOMAINS`/`TRUSTED_SUFFIXES`, sehingga penegakan domain tepercaya sepenuhnya bergantung pada lapisan JS (`automated-assessment.mjs:41`).
  - `TRUSTED_SUFFIXES` (`trusted-domains.mjs:19`) memasukkan `sch.id`, `desa.id`, dan `ac.id` secara global (berisiko blog mahasiswa/situs sekolah yang ter-deface menjadi sumber auto-trusted), serta memisahkan `kompas.com` dan `kompas.id` sebagai 2 grup independen.

### Aspek 5 — Kualitas & Cakupan Test (`6.0 / 10`)

Suite `141/141` (`lint` + `typecheck` + `node --test`, termasuk PGlite SQL RPC/RLS di `tests/check-pipeline-db.test.mjs`) lulus bersih dalam 10.7s. Namun terdapat **blind spot kritis** yang membuat bug P0 dan beberapa bug P1/P2 lolos:
- **`tests/automated-assessment.test.mjs`:**
  - **0 test negatif** untuk cabang full wrapper (`comparison.verdict` disetel `"valid"`/`"hoax"`): `L21-48` (coverage partial, context unknown/differs, salah tahun, salah angka, ID duplikat/palsu) **semuanya hanya menguji cabang legacy** (`comparison.verdict === undefined`), sementara `L74-77` hanya menguji kasus positif full wrapper.
- **`tests/gemini-key-failover.test.mjs`:**
  - Tidak menguji `src/lib/analysis/server.ts` (wiring `createGenerate`, `httpOptions.timeout`, log `onFailover`, `finishReason`).
  - Tidak menguji `401` dan expiry cooldown 5 menit (`authCooldownMs`), failover `5xx` lintas key, single-key `429` retry, pre-aborted `AbortSignal` (`throw undefined`), skenario 1 ready key dari 3 key (`0 retry`), error jaringan non-HTTP, maupun pembersihan cooldown saat probe all-cooldown sukses.
- **`tests/web-evidence.test.mjs`:**
  - Tidak menguji skenario 5 hasil Call 1 bertipe trusted dengan `raw_content: null` (pemborosan Call 2), 2 hasil trusted dari domain yang sama (skip Call 2), `loadArticle` menimpa `published_date` valid menjadi `null`, maupun URL `/extract` berbeda trailing slash/kapitalisasi.
- **`tests/evidence-comparison.test.mjs`:**
  - Tidak menguji URL karangan di `summary`/`reason`/`limitations`, double 32 KB limit pasca-ekspansi kutipan, maupun `gateNote` terpotong saat `reason` mendekati 7900 karakter.
- **Integrasi Live (T7):** Belum ada verifikasi nyata terhadap Tavily API untuk wildcard `*.go.id` di `include_domains` dan terhadap Gemini `gemini-3.5-flash-lite` untuk schema `anyOf` 5 artikel panjang.

### Aspek 6 — Kesiapan Produksi / Deploy (`4.5 / 10`)

**Vonis: Belum Siap.** Selain **P0-1** yang langsung membuka celah misinformasi berlabel `Valid`/`Hoaks` ke pengguna, seluruh rute produksi AI-04 (ekstraksi + 2-pass Tavily + full wrapper + failover multi-key) **belum pernah lulus uji live end-to-end (T7)**, berisiko menabrak `maxDuration = 90s` & DB lease `90s` pada input URL, masih membocorkan `error.message` ke log, dan `maxDuration = 90` mensyaratkan Vercel Pro (tidak akan berjalan di batas timeout plan Vercel Hobby).

---

## 3. Kelebihan Utama Orkestrasi Saat Ini

1. **Atomisitas DB, Lease Token Anti-Stale, & Pemisahan Editorial vs Otomatis (`src/lib/check-service.mjs:45-103`, `supabase/migrations/0005_check_pipeline.sql:37-125`, `0008_automated_assessment.sql:19-67`):** `reserve_check` → kerja eksternal → `complete_check` / `fail_check` mengikat lease UUID sehingga worker terlambat tidak dapat menimpa job baru (`40001`). `reports` selalu tersimpan `verdict='unverified'` & `review_status='draft'`, sementara penilaian otomatis tersimpan privat di `report_private.automated_assessment` dengan RLS `service_role`-only.
2. **Pemilihan Kutipan Berbasis ID Kalimat (`src/lib/analysis/evidence-comparison.mjs:105-132,157-166`, `src/lib/evidence/tavily-search.mjs:21-48`):** Model memilih `quoteSentenceId` dari enum kalimat `quotable` milik dokumen itu saja; server mengambil kalimat literal dari dokumen dan memverifikasi span UTF-16 serta SHA-256 `documentHash`, mencegah kutipan karangan.
3. **Degradasi Terkendali untuk Ekstraksi & Kegagalan Parsial Dokumen (`src/lib/analysis/claim-extraction.mjs:13-16,24-41,59-78`, `evidence-comparison.mjs:81-97,128`, `claim-pipeline.mjs:79-98`):** `normalizeClaimText` menghapus bullet/penomoran tanpa menulis ulang isi, `wholeTextFallback` menyelamatkan teks pendek `<= 1000` char tanpa parafrase model, kutipan rusak pada 1 dokumen hanya menurunkan item tersebut menjadi `unclear`, dan `no_candidates` / metadata-only menghasilkan draft `unverified` (`analysisAvailable: false`) secara jujur.
4. **Fondasi SSRF & Transport Aman (`src/lib/ingestion/safe-article-fetch.mjs:13-95`, `src/lib/evidence/tavily-search.mjs:10-17,105,168`):** Blokir IP non-publik/link-local/loopback/reserved, DNS pinning, revalidasi setiap redirect hop (maks 3), batas 512 KB, timeout 8s; komunikasi ke Tavily memakai endpoint tetap dengan `redirect: "error"` dan cap respons 512 KB.
5. **Lapisan Failover Multi-Key Gemini yang Terstruktur Bersih (`src/lib/analysis/gemini-keys.mjs:5-17,63-128`, `src/lib/analysis/server.ts:12-39`):** Deduplikasi key 1→2→3, `server-only`, shared cooldown state lintas `extract → compare`, berhenti pada `400/404`, dan log failover bebas secret (`cekfakta_check:gemini:failover_1_to_2`).

---

## 4. Temuan Masalah / Risiko (Urut P0 → P1 → P2 → Nitpick)

### [P0 — Kritis / Deploy Blocker]

#### P0-1: Jalur Full Wrapper di `automated-assessment.mjs` Mem-bypass Gerbang Konteks, Coverage, Tahun, Kuantitas, dan Fail-Open terhadap `evidenceId` Palsu/Duplikat
- **Lokasi:** `src/lib/analysis/automated-assessment.mjs:28-63` (dibandingkan jalur legacy `L65-96`), `src/lib/analysis/evidence-comparison.mjs:167-175`, `src/lib/analysis/claim-pipeline.mjs:50-55`.
- **Skenario Kegagalan Nyata (Terverifikasi):** Karena `evidence-comparison.mjs:167` mewajibkan `verdict`, **100% hasil comparator produksi mengeksekusi blok `if (comparison.verdict ...)` di `automated-assessment.mjs:28-63`**. Di blok ini:
  - Tidak ada pengecekan `item.context` (`actor/time/location/event`), `item.coverage === "full"`, `years(claim)`, maupun `quantities(claim)`.
  - Baris `L39` melakukan `if (!source || seen.has(item.evidenceId)) continue;` (fail-open), berbeda dari jalur legacy `L71` yang langsung `return outcome("unverified", "partial_context")`.
  - Baris `L60` langsung mengembalikan `comparison.verdict`.
  - Dalam reproduksi terhadap fungsi `assessEvidence` dengan klaim tahun 2025 angka 42 dan 2 kutipan sumber tepercaya (`kompas.com`, `tempo.co`) bertahun 2024 angka 999, `coverage: "partial"`, keempat field `context: "differs"`, ditambah 1 item `evidenceId: "forged-unknown-id"` & duplikat `contradicts`, serta `comparison.verdict: "valid"` → `assessEvidence()` mengembalikan **`verdict: "valid", reasonCode: "supported"`** (sedangkan jalur legacy pada data yang sama mengembalikan `unverified` / `partial_context`).
  - Selain itu, `claim-pipeline.mjs:52-54` hanya memiliki template `gateNote` untuk `conflicting_evidence` dan `insufficient_sources`, belum menangani `partial_context`.
- **Rekomendasi Perbaikan:** Satukan logika validasi `assessEvidence` agar jalur full wrapper wajib lulus seluruh guard legacy (`coverage === "full"`, keempat `context === "matches"`, `years(claim)`, `quantities(claim)` untuk `supports`, deteksi konflik termasuk sanggahan parsial `relevant`, dan fail-closed pada `evidenceId` tidak dikenal/duplikat). `comparison.verdict` hanya boleh **memperketat** ke `unverified` (jika model menyatakan `unverified`), tidak pernah melonggarkan gerbang server. Perbarui `claim-pipeline.mjs:52-54` untuk `partial_context`, dan tambahkan test negatif penuh untuk full wrapper di `tests/automated-assessment.test.mjs`.

---

### [P1 — Tinggi]

#### P1-1: Worst-Case Latency Melampaui `maxDuration = 90s`, Client Timeout `95s`, dan DB Lease `90s` Tanpa Global Deadline
- **Lokasi:** `src/app/api/check/route.ts:8`, `src/app/api/admin/reports/analyze/route.ts:5`, `src/components/check-form.tsx:57`, `supabase/migrations/0005_check_pipeline.sql:75`, `src/lib/bounded-json.mjs:4`, `src/lib/ingestion/safe-article-fetch.mjs:68`, `src/lib/analysis/server.ts:51,60`, `src/lib/evidence/tavily-search.mjs:103,168,178-187`.
- **Skenario Kegagalan Nyata:** Request URL yang memicu 2-pass Tavily + `/extract` + `loadArticle` + `compare` lambat membutuhkan hingga **92s pasca-lease** (melampaui DB `lease_until = 90s` sebesar 2s → `complete_check` melempar error `40001`) dan **98s total HTTP** (melampaui `maxDuration = 90s` sebesar 8s & client `AbortSignal.timeout(95000)` sebesar 3s). Input teks pun sudah di **90s** (margin 0 ms; **91s** bila `fail_check`). Jika dideploy di Vercel Hobby (<90s), kedua route akan selalu terpotong di tengah proses.
- **Rekomendasi Perbaikan:** Tetapkan global `deadlineAt` per request (mis. 75s untuk Vercel Pro / 50s untuk Hobby), teruskan `request.signal` yang digabung dengan deadline ke setiap tahap, dan batasi total waktu `tavily-search` (mis. maks 18–20s) serta `compare` menjadi `Math.min(35000, remainingMs - 3000)`.

#### P1-2: Kebocoran `error.message` / Exception Mentah ke Log Server
- **Lokasi:** `src/lib/check-service.mjs:97` dan `src/app/api/check/route.ts:34`.
- **Skenario Kegagalan Nyata:** Kedua baris mencetak `error.message` mentah ke `console.warn` (terbukti langsung saat `npm.cmd test` mencetak `cekfakta_check_service_error: PRIVATE_ERROR` dari `tests/check-service.test.mjs:42`). Error PostgREST, HTTP client, atau exception tak terduga dapat membocorkan detail internal/URL ke log produksi — melanggar prinsip fixed-label logging di `src/lib/check-server.ts:31` dan `AGENTS.md`.
- **Rekomendasi Perbaikan:** Log hanya allowlisted `error.code` (untuk `CheckError`) atau label tetap `"unexpected_error"` untuk exception lain.

#### P1-3: Tidak Ada Validasi Anti-URL Karangan di `summary`, `reason`, dan `limitations` (`evidence-comparison.mjs`)
- **Lokasi:** `src/lib/analysis/evidence-comparison.mjs:75-77` (bandingkan dengan `src/lib/analysis/evidence-analysis.mjs:35`) dan `src/lib/analysis/automated-assessment.mjs:59`.
- **Skenario Kegagalan Nyata:** Model comparator dapat menyisipkan URL karangan seperti `https://fake.example/1` atau `www.palsu.example` ke `summary`, `reason`, atau `limitations` dan langsung lolos `validateComparisons` ke pengguna maupun `report_private.automated_assessment.reason` — melanggar aturan `AGENTS.md` (*"Never invent source URLs"*).
- **Rekomendasi Perbaikan:** Tolak atau strip pola `/https?:\/\/|www\./i` pada `summary`, `reason`, dan `limitations` di `validateComparisons` + tambahkan regresi test.

#### P1-4: Cacat Urutan 2-Pass Tavily — Call 2 Membakar Kredit & Latensi Sebelum `extractMissing`/`loadArticle`
- **Lokasi:** `src/lib/evidence/tavily-search.mjs:130-161`.
- **Skenario Kegagalan Nyata:** Saat Call 1 (`include_domains`) mengembalikan 5 URL tepercaya dengan `raw_content: null` (lazim pada media Indonesia dengan `search_depth: "basic"`), `trustedWithContent.size` adalah `0` (`< 2`). Sistem langsung menembak Call 2 (+1 kredit Tavily & hingga +8s), lalu `merged` mengurutkan domain tepercaya di depan dan `.slice(0, 5)` **membuang 100% hasil Call 2** sebelum `extractMissing`/`loadArticle` mengisi teks 5 URL Call 1 tadi.
- **Rekomendasi Perbaikan:** Evaluasi pemicu Call 2 berdasarkan jumlah **grup domain tepercaya** dari Call 1 (atau jalankan `extractMissing`/`loadArticle` untuk kandidat tepercaya Call 1 lebih dulu bila perlu, baru Call 2 jika grup domain tepercaya ber-isi masih `< 2`).

#### P1-5: Mismatch Budget DB (`jobs-day=20` vs `web-search-day=10 cek`), Under-Counting Kredit Tavily, & Starvasi Kuota Admin
- **Lokasi:** `supabase/migrations/0005_check_pipeline.sql:65-70`, `0007_web_credit_budget.sql:12`, `src/lib/check-server.ts:36-40`, `src/app/api/admin/reports/analyze/route.ts:17`.
- **Skenario Kegagalan Nyata:** (1) Cek ke-11 s.d. ke-20 selalu lolos `reserve_check`, membakar kuota Gemini `extract`, lalu ditolak `reserve_web_search` (`503 web_search_unavailable` alih-alih `429 budget_exhausted`). (2) 1 cek AI-04 bisa menghabiskan hingga 3 kredit Tavily (Call 1 + Call 2 + `/extract`), sedangkan DB hanya memotong 2 unit. (3) Bucket yatim `factcheck-day` masih dipotong di `reserve_check`. (4) Trafik publik menghabiskan `web-search-day` milik `scope = "public-v1"` yang juga dipakai `/api/admin/reports/analyze`, sehingga admin ikut terkunci `503`.
- **Rekomendasi Perbaikan:** Rencanakan migrasi aditif (setelah persetujuan) untuk menyelaraskan `jobs-day` dan `web-search-day` (akuntansi 3 kredit/cek), menghapus `factcheck-day`, dan memberi cadangan/scope terpisah untuk admin.

#### P1-6: Cooldown In-Memory Tidak Terbagi Antar Instance Vercel & Regresi 0-Retry Saat Tersisa 1 Ready Key dari 3 Key
- **Lokasi:** `src/lib/analysis/server.ts:14` dan `src/lib/analysis/gemini-keys.mjs:115-122`.
- **Skenario Kegagalan Nyata:** (1) Pada Vercel serverless multi-instance / cold start, `sharedKeyCooldowns` tidak dibagikan antar instance sehingga burst request tetap memukul Key 1 yang sedang `429`/`403`. (2) Di `gemini-keys.mjs:115`, kondisi retry 1x mengecek `keys.length === 1` alih-alih `candidates.length === 1`, sehingga ketika 2 dari 3 key sedang cooldown dan key ke-3 kena `503` transient, tidak ada retry 1x.
- **Rekomendasi Perbaikan:** Ubah kondisi `L115` ke `candidates.length === 1 && RETRYABLE_SINGLE_KEY.has(status) && (keys.length === 1 || status !== 429)`, dan pertimbangkan store cooldown bersama bila trafik serverless meningkat.

#### P1-7: Uji Live AI-04 (T7) & Kompatibilitas Wildcard `*.go.id` Tavily Belum Terverifikasi
- **Lokasi:** `TASKS.md:26`, `HANDOFF_AI-04.md:187,279`, `src/lib/evidence/trusted-domains.mjs:33`, `src/lib/evidence/tavily-search.mjs:127`.
- **Skenario Kegagalan Nyata:** `SEARCH_INCLUDE_DOMAINS` mengirim 53 entri termasuk 7 wildcard (`*.go.id`, `*.ac.id`, `*.sch.id`, `*.mil.id`, `*.desa.id`, `*.edu`, `*.gov`) ke `include_domains` Tavily, namun belum pernah diuji ke `https://api.tavily.com/search` live. Jika Tavily menolak pola `*.go.id` dengan HTTP 400 atau mengabaikannya, seluruh Call 1 gagal `503 web_search_unavailable`.
- **Rekomendasi Perbaikan:** Selesaikan uji live T7 terhadap Supabase lokal/staging + Tavily + Gemini sebelum menandai `AI-04` `DONE` atau masuk `RELEASE-01`.

#### P1-8: Trust Boundary `TRUSTED_SUFFIXES` Terlalu Longgar & Anomali Kolaps Grup Domain Indonesia
- **Lokasi:** `src/lib/evidence/trusted-domains.mjs:6-19`, `src/lib/analysis/automated-assessment.mjs:17`, `supabase/migrations/0008_automated_assessment.sql:44`.
- **Skenario Kegagalan Nyata:** (1) `TRUSTED_SUFFIXES` meloloskan otomatis seluruh `*.sch.id`, `*.desa.id`, dan `*.ac.id` (rentan halaman/blog kampus atau sekolah yang ter-deface). (2) `"kompas.com"` dan `"kompas.id"` dihitung sebagai 2 grup terpisah meski 1 grup media, dan `"kumparan.com"` membuka ruang konten UGC. (3) Sebaliknya, `group()` 2-label membuat `kemdikbud.go.id` + `kemenkes.go.id`, `ugm.ac.id` + `ui.ac.id`, dan `republika.co.id` + `katadata.co.id` kolaps menjadi 1 grup → *false* `unverified`.
- **Rekomendasi Perbaikan:** Kurasi `TRUSTED_DOMAINS`/`TRUSTED_SUFFIXES` bersama tim redaksi (keluarkan `sch.id`/`desa.id` dari auto-trusted) dan selaraskan migrasi JS+SQL untuk pengelompokan multi-label `.go.id/.ac.id/.co.id/.or.id` (T9).

---

### [P2 — Sedang]

1. **Double 32 KB check pasca-ekspansi kutipan (`src/lib/analysis/evidence-comparison.mjs:64,115,131`):** JSON mentah model 30.221 byte lolos `resolveSentenceSelections` (`L115`), lalu diekspansi 5 kalimat panjang (~970 char) hingga melewati 32.000 byte dan ditolak `comparison_too_large` (`503`) di `L64`. **Fix:** Terapkan cap 32 KB pada respons mentah model saja, atau validasi objek hasil resolusi tanpa `JSON.stringify` ulang.
2. **`gateNote` terpotong habis saat `compared.reason` mendekati 7900 karakter (`src/lib/analysis/claim-pipeline.mjs:55,70`):** `compared.reason` 7900 char + `\n\n` + `gateNote` di-`.slice(0, 7900)` di `L70`, menghilangkan `gateNote` sepenuhnya. **Fix:** Pangkas `compared.reason` ke maks 7600 char sebelum menambahkan `gateNote`.
3. **`throw undefined` pada `AbortSignal` pre-aborted (`src/lib/analysis/gemini-keys.mjs:88,92-94`):** Bila `signal?.aborted` sudah `true` sebelum iterasi pertama, `lastError` masih `undefined`. **Fix:** `throw lastError ?? signal?.reason ?? new Error("aborted")`.
4. **Cooldown tidak dihapus saat probe sukses & prioritas `earliest` (`src/lib/analysis/gemini-keys.mjs:76-85,97`):** Ketika probe all-cooldown berhasil, `state.delete(idx)` tidak dipanggil; selain itu `earliest` dapat memilih key `401/403` (revoked) yang sisa waktunya lebih pendek daripada key `429`. **Fix:** Panggil `state.delete(idx)` saat `invoke()` sukses; prioritaskan probe `429` dibanding `401/403`.
5. **Tavily Call 2 menghitung jumlah URL, bukan grup domain (`src/lib/evidence/tavily-search.mjs:130-136`):** 2 artikel dari domain sama (`kompas.com/a` & `kompas.com/b`) menghasilkan `trustedWithContent.size === 2` dan melewatkan Call 2, padahal 1 grup domain mustahil lolos gerbang `>= 2` grup. **Fix:** Hitung grup domain tepercaya unik.
6. **`loadArticle` menimpa `published_date` valid dengan `null` (`src/lib/evidence/tavily-search.mjs:184`):** Bila HTML tidak punya tag tanggal sehingga `article.publishedAt === null`, `published_date` ISO dari Tavily tertimpa `null`. **Fix:** `published_date: article.publishedAt ?? result.published_date ?? null`.
7. **Pencocokan URL `/extract` tanpa normalisasi (`src/lib/evidence/tavily-search.mjs:172`):** `item.url === result.url` sensitif terhadap beda kapitalisasi host atau trailing slash. **Fix:** Gunakan `normalizeCandidateUrl(item?.url)` saat mencocokkan.
8. **Input 20–21 char berbullet lolos 400 lalu menjadi 503 (`src/lib/check-input.mjs:26`, `claim-extraction.mjs:96-97`, `check-service.mjs:39`):** Input `"- 1234567890123456789"` (21 char) lolos `parseCheckInput` namun menjadi 19 char setelah `normalizeClaimText`, memicu `invalid_input` → HTTP `503 analysis_unavailable` setelah membakar kuota `reserve_check`. **Fix:** Normalisasi atau cek panjang pasca-strip bullet di `parseCheckInput`, atau petakan `invalid_input` ke 400.
9. **Silent document drop pada batas 80 KB (`src/lib/analysis/evidence-comparison.mjs:149-154`, `claim-pipeline.mjs:64`):** Ketika dokumen penuh dijatuhkan agar payload muat 80 KB, `claim-pipeline.mjs:64` tidak menambahkan catatan limitation. **Fix:** Tambahkan catatan ketika `compared.comparisons.length < result.documents.length` atau kembalikan metadata `droppedDocumentCount`.
10. **Risiko HTTP `400` kompleksitas JSON schema `anyOf` 5 dokumen (`src/lib/analysis/evidence-comparison.mjs:157-170`):** 5 cabang `anyOf` × ratusan integer enum `quoteSentenceId` berisiko memicu batas kompleksitas schema Gemini (`400`, tanpa retry/failover). Wajib diverifikasi pada 5 artikel Indonesia panjang saat uji live.
11. **Dead code & kontrak rawan `reviewTextForAdmin` + `analyzeClaimFromMetadata` (`src/lib/analysis/server.ts:42-46,75-80`):** Tidak dipakai oleh route produksi mana pun (`/api/admin/reports/analyze/route.ts:17` memakai `checkAdminRequest`), dan `reviewTextForAdmin` langsung gagal bila `context.reserveWebSearch` tidak diisi. **Fix:** Hapus atau sambungkan kontraknya secara konsisten.
12. **Observabilitas `onFailover`, error jaringan non-HTTP, & instansiasi `GoogleGenAI` (`src/lib/analysis/server.ts:21-29`, `gemini-keys.mjs:104`):** `onFailover` tidak mencetak `status` (`429` vs `403` vs `503`), error jaringan non-HTTP (`status === undefined`) tidak di-failover/retry, dan `new GoogleGenAI` dibuat ulang tiap panggilan.
13. **Ketidaksinkronan UTF-16 `.length`/`.slice` vs PostgreSQL `char_length()` (`0006_web_evidence.sql:25`, `0008_automated_assessment.sql:29,47`, `evidence-comparison.mjs:109`, `automated-assessment.mjs:59`):** Emoji/surrogate pair berpotensi membuat kalimat 20 UTF-16 unit (19 code point) gagal constraint SQL atau `.slice(0, 990)` membelah surrogate pair. **Fix:** Gunakan `[...str].length` / pemotongan berbasis code point (`Array.from(str).slice(0, max).join("")`).

---

### [Nitpick]

1. **Redundansi `TRUSTED_DOMAINS` (`src/lib/evidence/trusted-domains.mjs:8,14,19`):** `"komdigi.go.id"` dan `"tvri.go.id"` sudah tercakup oleh `"go.id"` di `TRUSTED_SUFFIXES`.
2. **Komentar regex `LIST_MARKER` (`src/lib/analysis/claim-extraction.mjs:9-10`):** Komentar menyebut `"a) "`, tetapi regex `\(?\d{1,2}[.)]` hanya cocok dengan angka.
3. **Mutasi properti pada objek `Array` (`src/lib/analysis/evidence-comparison.mjs:98-101`):** Menempelkan `.verdict`, `.summary`, `.reason`, `.limitations` langsung ke array `comparisons` (rawan hilang bila di-spread/serialisasi).
4. **Dead code `comparison.reasonCode` (`src/lib/analysis/automated-assessment.mjs:30`):** `evidence-comparison.mjs` tidak pernah mengembalikan `reasonCode`.
5. **Eksplisitasi runtime Node pada route admin (`src/app/api/admin/reports/analyze/route.ts:5`):** Belum menyertakan `export const runtime = "nodejs";` seperti `src/app/api/check/route.ts:7`.

---

## 5. Cek Konsistensi Dokumen vs Implementasi

| Klaim Dokumen | Lokasi Dokumen | Status vs Kode Nyata |
|---|---|---|
| Alur publik & admin tidak memanggil Google Fact Check (full Tavily) | `HANDOFF_AI-04.md:184,200-201` | **AKURAT** (`check-server.ts:15-24`, `analyze/route.ts:17`). |
| Input berbullet & kutipan meleset tidak lagi 503 | `HANDOFF_AI-04.md:185` | **SEBAGIAN TIDAK AKURAT** — input bullet 20–21 char tetap 503 (`check-input.mjs:26`, `claim-extraction.mjs:96-97`), dan teks `> 1000` char tetap 503 (`claim-extraction.mjs:63`). |
| `valid/hoax` hanya muncul jika ≥2 grup domain tepercaya punya kutipan terverifikasi + konteks/coverage/tahun/angka cocok | `HANDOFF_AI-04.md:186`, `docs/03_VALIDATION_POLICY.md:8`, `AGENTS.md` | **DILANGGAR (P0-1)** — jalur full wrapper (`automated-assessment.mjs:28-63`) mem-bypass `context`, `coverage === "full"`, `years`, `quantities`, serta fail-open pada ID palsu/duplikat (`L39`). |
| `model verdict/confidence is ignored` | `automated-assessment.mjs:22` | **TIDAK AKURAT** — `L28` & `L60` langsung mengembalikan `comparison.verdict`. |
| Jumlah test `134/134` | `TASKS.md:26,49`, `HANDOFF_AI-04.md:187,266`, `CHANGELOG.md:5,12` | **KEDALUWARSA** — suite aktual **`141/141 PASS`** setelah penambahan `fallback_plan.md`; `CHANGELOG.md` juga belum mencatat `fallback_plan.md`. |
| `docs/14_GEMINI_ANALYSIS.md`: batas 80 KB, downgrade unclear, 35s, 8192 token, multi-key | `docs/14_GEMINI_ANALYSIS.md:5-10` vs `L26,47` | **INKONSISTEN INTERNAL** — bagian atas sudah diperbarui, namun `L26` & `L47` di file yang sama masih menulis 48 KB, gagal saat quote rusak, timeout 15s, tanpa retry, dan 3072 token. |
| `docs/05_API_CONTRACT.md`: hanya menyebut `GEMINI_API_KEY` dan "retry 1x" | `docs/05_API_CONTRACT.md:6,10` | **BELUM SINKRON** dengan multi-key failover (`GEMINI_API_KEY_2`/`3`) di `fallback_plan.md`. |
| `fallback_plan.md`: failover 1→2→3, cooldown 60s/5m, stop 400/404, all-cooldown recovery, 1-key retry 1x | `fallback_plan.md:14-30` | **AKURAT pada jalur utama**, dengan 3 bug edge-case: pre-aborted `throw undefined` (`L88,92-94`), `1 ready of 3` tanpa retry (`L115`), dan cooldown tidak dihapus saat probe sukses (`L97`). |
| `fallback_plan.md`: log hanya label indeks aman tanpa pesan mentah | `fallback_plan.md:32` | **AKURAT di `server.ts:22`**, tetapi **TIDAK KONSISTEN** dengan `check-service.mjs:97` & `route.ts:34` yang mencetak `error.message` mentah. |
| `HANDOFF_AI-04.md`: `reviewTextForAdmin` dipakai jalur admin | `HANDOFF_AI-04.md:116,201` | **DEAD CODE** — `/api/admin/reports/analyze/route.ts:17` memakai `checkAdminRequest`. |
| `HANDOFF_AI-04.md` T7: uji manual 2 klaim masih BLOCKED | `HANDOFF_AI-04.md:187,279`, `TASKS.md:26` | **JUJUR & AKURAT** (`AI-04` tetap `IN_PROGRESS`). |

---

## 6. Rekomendasi Langkah Berikutnya (5 Poin Paling Berdampak)

1. **[P0 — Wajib Pertama] Tutup Bypass Gerbang Bukti di `automated-assessment.mjs:28-63` & Tambah Test Negatif Full Wrapper:** Wajibkan seluruh guard legacy (`coverage === "full"`, keempat `context === "matches"`, `years(claim)`, `quantities(claim)` pada `supports`, konflik termasuk sanggahan parsial `relevant`, serta fail-closed untuk `evidenceId` palsu/duplikat), pastikan `comparison.verdict` tidak pernah melonggarkan gerbang server, perbarui `gateNote` untuk `partial_context` di `claim-pipeline.mjs:52-54`, dan tambahkan regresi negatif penuh di `tests/automated-assessment.test.mjs`.
2. **[P1] Terapkan Global Deadline + Propagasi `AbortSignal` & Perbaiki Urutan 2-Pass Tavily:** Terapkan deadline tunggal per request (mis. 75s untuk Vercel Pro / 50s untuk Hobby) yang diteruskan bersama `request.signal` ke seluruh tahap; perbaiki `tavily-search.mjs` agar Call 2 hanya berjalan bila grup domain tepercaya Call 1 `< 2` (atau sesudah `extractMissing`/`loadArticle` pada kandidat tepercaya), pertahankan `published_date` Tavily (`article.publishedAt ?? result.published_date`), dan normalisasi URL hasil `/extract`.
3. **[P1] Sanitasi Log Error & Tutup Celah Integritas/Failover:** Hapus pencetakan `error.message` mentah di `check-service.mjs:97` & `route.ts:34`; blokir/strip URL karangan (`/https?:\/\/|www\./i`) di `evidence-comparison.mjs:75-77`; perbaiki double 32 KB check (`L64`/`L115`), pemotongan `gateNote` (`claim-pipeline.mjs:55,70`), bug `candidates.length === 1`, `state.delete(idx)` saat sukses, dan `throw lastError ?? ...` di `gemini-keys.mjs` + lengkapi unit test blind spot.
4. **[P1] Selesaikan Uji Live End-to-End (T7 + Wildcard Tavily + Schema 5 Dokumen):** Jalankan uji nyata terhadap Supabase lokal/staging + Tavily live + Gemini `gemini-3.5-flash-lite` untuk memverifikasi (a) `SEARCH_INCLUDE_DOMAINS` (`*.go.id`, dst.) diterima Tavily tanpa 400, (b) schema `anyOf` 5 artikel panjang tidak terkena `400`, dan (c) 2 klaim manual T7 berhasil sebelum menandai `AI-04` `DONE`.
5. **[P1/P2] Selaraskan Budget DB, Kuota Admin, & Kurasi Domain Indonesia:** Buat migrasi aditif (setelah persetujuan) untuk menyelaraskan `jobs-day` dan `web-search-day` (akuntansi 3 kredit Tavily/cek, cadangan/scope terpisah untuk admin, hapus `factcheck-day`), kurasi `TRUSTED_DOMAINS`/`TRUSTED_SUFFIXES` bersama tim redaksi (`sch.id`/`desa.id`/`kompas.com`+`kompas.id`), dan jadwalkan migrasi sinkron JS+SQL untuk grup domain multi-label `.go.id/.ac.id/.co.id/.or.id`.
