# Laporan Implementasi Fallback Multi-API-Key Gemini

> **Tanggal:** 2 Desember 2026  
> **Cakupan:** Failover server-side hingga 3 API key Gemini (`GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`) tanpa mengubah `.env.local`, skema DB, maupun melakukan `commit`/`push`/`deploy`.

---

## 1. Ringkasan Arsitektur Failover

Failover ditempatkan di lapisan client server Gemini sehingga seluruh modul hilir (`extractCandidateClaim`, `compareClaimWithEvidence`, `analyzeClaimFromMetadata`) langsung mendapat ketahanan multi-key tanpa mengubah logika ekstraksi, comparator, atau gerbang assessment.

```
Request (/api/check atau /api/admin/reports/analyze)
  └─ parseGeminiKeys(process.env) -> [Key 1, Key 2?, Key 3?] (trimmed & deduplicated)
       └─ createKeyFailoverGenerate (berbagi sharedKeyCooldowns lintas extract & compare)
            ├─ Pilih key yang tidak sedang cooldown (urutan 1 -> 2 -> 3)
            ├─ Jika gagal 429         -> cooldown 60 detik, langsung pindah key berikutnya
            ├─ Jika gagal 401/403     -> cooldown 5 menit, langsung pindah key berikutnya
            ├─ Jika gagal 500/502/503/504 -> pindah key berikutnya (atau retry 1x jeda 1,5s bila hanya 1 key)
            └─ Jika gagal 400/404 / abort / sisa waktu <= 2s -> langsung berhenti tanpa pindah key
```

---

## 2. Aturan Failover, Cooldown, Timeout & Keamanan

- **Urutan & Deduplikasi Key (`parseGeminiKeys`):** Membaca `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` dari environment server, men-trim spasi, membuang nilai kosong, dan mencegah key duplikat dipanggil berulang.
- **State Cooldown Lintas Tahap (`createKeyFailoverState`):** Disimpan di memori proses Node (`sharedKeyCooldowns` di `src/lib/analysis/server.ts`). Jika tahap `extract` terkena `429` pada Key 1, tahap `compare` pada permintaan yang sama (maupun permintaan berikutnya di instance hangat yang sama) otomatis langsung memakai Key 2 selama masa cooldown.
- **Pemulihan Saat Semua Key Cooldown:** Apabila seluruh key sedang dalam masa cooldown, panggilan baru tetap mencoba 1 kali pada key dengan sisa waktu cooldown paling singkat; jika tetap gagal, error asli (`429` / `model_rate_limited`) dikembalikan secara jujur tanpa mengarang hasil.
- **Kompatibilitas 1 Key:** Bila hanya `GEMINI_API_KEY` yang diisi, sistem tetap mempertahankan perilaku AI-04 (retry 1x dengan jeda 1,5 detik untuk `429/500/502/503/504` selama sisa budget waktu `> 5.000 ms` dan tidak di-abort).
- **Batas Waktu Route:** Tidak ada jeda tidur saat berpindah ke key cadangan; failover berhenti jika `AbortSignal` aktif atau sisa anggaran waktu `<= 2.000 ms` agar tetap aman di bawah `maxDuration = 90 detik`.
- **Keamanan Secret & Log:** Seluruh key hanya dibaca di server (`server-only`, tidak pernah `NEXT_PUBLIC_`). Log failover hanya mencatat label indeks aman seperti `cekfakta_check:gemini:failover_1_to_2` — tidak pernah mencetak nilai key, potongan key, atau respons mentah.
- **Catatan ToS:** Gunakan key cadangan dari proyek/billing yang sah sesuai Terms of Service Google Gemini API, bukan untuk mengakali batas gratis dengan banyak akun.

---

## 3. Cara Konfigurasi (Lokal & Vercel)

Tambahkan 1 atau 2 key cadangan di `.env.local` (untuk lokal) atau **Vercel → Project Settings → Environment Variables** (untuk produksi):

```env
GEMINI_API_KEY=<key_utama>
GEMINI_API_KEY_2=<key_cadangan_1_opsional>
GEMINI_API_KEY_3=<key_cadangan_2_opsional>
GEMINI_MODEL=gemini-3.5-flash-lite
```

*(Jika hanya `GEMINI_API_KEY` yang diisi, aplikasi tetap berjalan normal tanpa error.)*

---

## 4. Daftar File yang Diubah / Ditambah

### Ditambah
- `src/lib/analysis/gemini-keys.mjs` — `parseGeminiKeys`, `createKeyFailoverState`, dan `createKeyFailoverGenerate`.
- `tests/gemini-key-failover.test.mjs` — 7 unit test (parsing/dedup, failover `429` + cooldown skip, failover berantai 3 key + shared state, non-failover `400/404`, semua key `429`, abort & timeout budget `<= 2000 ms`, dan mode 1-key retry 1x).
- `fallback_plan.md` — Dokumen laporan ini.

### Diubah
- `src/lib/analysis/server.ts` — Wiring `parseGeminiKeys`, `sharedKeyCooldowns`, dan `createKeyFailoverGenerate` pada `createGenerate(timeoutMs)`.
- `src/lib/check-server.ts` — Pengecekan `enabled` memakai `parseGeminiKeys(process.env).length > 0`.
- `.env.example` — Dokumentasi variabel opsional `GEMINI_API_KEY_2` dan `GEMINI_API_KEY_3`.
- `docs/14_GEMINI_ANALYSIS.md` — Dokumentasi mekanisme failover multi-key pada bagian Ketahanan Gemini.
- `docs/24_SUPABASE_CLOUD_MIGRATION.md` — Menambahkan `GEMINI_API_KEY_2` dan `GEMINI_API_KEY_3` ke daftar Environment Variables.

---

## 5. Hasil Verifikasi Persis

| Perintah | Hasil | Keterangan |
|---|---|---|
| `npm.cmd run lint` (`eslint .`) | **PASS (exit 0)** | 0 error, 0 warning |
| `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 error |
| `npm.cmd test` (`node --test tests/*.test.mjs`) | **PASS (exit 0)** | **141 tests: 141 pass, 0 fail** (termasuk 7 test baru di `tests/gemini-key-failover.test.mjs`) |
| `npm.cmd run build` (`next build`) | **PASS (exit 0)** | Next.js `16.4.6` (Turbopack), seluruh route statis dan dinamis berhasil dibangun |
