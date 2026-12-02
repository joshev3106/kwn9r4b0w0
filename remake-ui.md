# Laporan Remake UI — Detect-In

> **Tanggal:** 1 Desember 2026  
> **Sumber desain:** Figma (`fileKey: UVSrmYcoeKK0FnXjTtJ0Ha`, 5 layar utama)  
> **Cakupan:** Seluruh antarmuka publik (`/` , `/check`, `/reports`, `/reports/[id]`) dan admin (`/admin/login`, `/admin`, `/admin/[id]`) tanpa mengubah skema database, kebijakan RLS/Auth, maupun `.env.local`.

---

## 1. Ringkasan Remake UI (5 Layar Figma + Rute Pendukung)

1. **Landing Page (`/` — `node-id: 22:151`)**
   - Header sticky putih berlogo **Detect-In**, navigasi (`Cek Berita`, `Laporan`, `Cara Kerja`), tautan `Masuk`, dan CTA solid `#237A57` `Periksa Sekarang` (dengan menu mobile responsif).
   - Hero terpusat berlatar `#F5F7F6` dengan ilustrasi kiri-kanan (`hero-left.png`, `hero-right.png` tersembunyi pada viewport `< 1120px`), pill `Detect-In · Verifikasi Informasi Publik`, judul berpenekanan hijau, **3 kartu statistik nyata** dari Supabase (`Klaim Terverifikasi`, `Hoaks Terdeteksi`, `Belum Diverifikasi`; tampil `—` jika DB tidak aktif), kartu `CheckForm` bertab (`Tautan berita` | `Teks berita`), dan chip **Fokus Kategori** (`Pendidikan`, `Politik`, `Konservasi Alam`).
   - Bagian `#cara-kerja` berlatar putih dengan 4 langkah (`1. Input Klaim`, `2. Cari Sumber`, `3. Analisis Bukti`, `4. Tinjauan Laporan`).
   - Bagian **Laporan Terbaru** menampilkan hingga 3 laporan terpublikasi nyata dari Supabase dalam format tabel ringkas (responsif menjadi kartu pada mobile) dan tautan `Lihat semua laporan →`.
   - Footer 3 kolom (`Detect-In`, `Navigasi`, `Informasi` termasuk `Admin Login`).

2. **Halaman Cek Berita (`/check`)**
   - Menggunakan komponen `CheckForm` baru dengan tampilan bertab Detect-In, validasi masukan, indikator loading, dan kartu hasil FE-03 (`Saran untuk Anda`, `VerdictBadge`, `Kabar yang diperiksa`, `<details>` `Lihat alasan dan sumber`, kutipan sumber, batasan, ID draft).

3. **Direktori Laporan Publik (`/reports` — `node-id: 17:796`)**
   - Bar filter membulat: input pencarian dengan ikon kaca pembesar, dropdown `Semua Kategori`, dropdown `Semua Status`, tombol `Tampilkan`, dan tombol `Reset`.
   - Tabel laporan terpublikasi (`Status Verifikasi | Klaim untuk Diverifikasi | Kategori | Diterbitkan | Baca Laporan`) dengan tombol `Baca Detail →` dan footer rentang jumlah + pagination.
   - Empty state terpusat `Belum Ada Laporan yang Cocok` dengan tombol `Hapus Semua Filter`.

4. **Detail Laporan (`/reports/[id]` — `node-id: 17:604`)**
   - Breadcrumb (`Laporan › Kategori › ID singkat`) + tautan `← Kembali ke Laporan`.
   - Layout 2 kolom (`1fr 320px`):
     - **Kolom utama:** Kartu header (`VerdictBadge` + status `Dipublikasikan`, judul klaim `<h1>`, metadata tanggal/peninjau, ringkasan), kartu **Rincian Analisis Redaksi** (boks `Klaim Publik` + uraian analisis), kartu **Daftar Sumber & Referensi Bukti** (tombol `Kunjungi Sumber ↗`, penerbit, tanggal, kutipan), serta banner mint **Tentang Hasil & Metodologi Verifikasi Detect-In**.
     - **Sidebar:** Kartu **Informasi Laporan** dengan aksi client `Bagikan Laporan` (Web Share API / salin URL) dan `Unduh Salinan PDF` (`window.print()` dengan `@media print`), serta kartu **Laporan Terkait** yang memuat hingga 3 laporan terpublikasi nyata di kategori yang sama.

5. **Admin Login (`/admin/login` — `node-id: 17:3`)**
   - Halaman penuh berlatar forest green `#113C2B` dengan logo `detect-in-logo.svg`, judul **Detect-In**, subjudul *Portal verifikasi dan manajemen redaksi*, kartu form putih (Email admin + Kata sandi dengan ikon & tombol tampil/sembunyikan kata sandi), dan tautan `← Kembali ke Beranda`.

6. **Admin Dashboard & Editor (`/admin`, `/admin/[id]` — `node-id: 17:211`)**
   - Dibungkus `AdminShell`: sidebar kiri `#113C2B` (`Detect-In Admin`, menu `Antrean Tinjauan`, `Buat draft`, `Laporan Publik ↗`, `Beranda Publik ↗`, profil email editor + tombol `Keluar`).
   - Halaman `/admin`: 4 kartu KPI nyata dari `counts` API (`Menunggu Tinjauan (Draft)`, `Dipublikasikan`, `Diarsipkan`, `Total Laporan`), bar filter (pencarian klaim, kategori, status termasuk `Semua Status`, `Reset`, `Muat ulang`), tabel antrean dengan tombol `Edit Laporan` dan `Tinjau`, serta pagination.
   - Halaman `/admin/[id]` & `/admin/new`: Editor BE-03/AI-02 lengkap di dalam `AdminShell`, disusun dengan layout **2 kolom seimbang** pada desktop (`admin-editor-grid`: form editor utama di kiri; kartu *Penilaian otomatis*, *Keputusan editorial*, *Kandidat referensi*, dan *Riwayat perubahan* di kolom kanan), sidebar admin sticky (`height: 100vh`) agar navigasi & tombol keluar selalu terlihat, transisi klik/active halus tanpa kedipan (`setLoaded(false)` & `setResult(null)` dihilangkan saat simpan/filter), serta pengingat visual apabila `automated_assessment.verdict` bernilai `valid`/`hoax` sedangkan dropdown `Hasil tinjauan` editorial masih `unverified`.

---

## 2. Design Tokens & Tipografi

- **Brand:** `Detect-In`
- **Font (`next/font/google`):** `Plus Jakarta Sans` (`--font-display`, heading/brand) & `Inter` (`--font-sans`, body/UI).
- **Palet Warna:**
  - Latar utama: `#F5F7F6` (`--bg`)
  - Permukaan kartu: `#FFFFFF` (`--surface-1`), `#F9FAFB` (`--surface-2`), `#F3F4F6` (`--surface-3`)
  - Teks utama & sekunder: `#111827` (`--text`), `#4B5563` (`--text-secondary`), `#5B6472` (`--text-muted`, disesuaikan agar kontras WCAG AA tetap aman)
  - Aksen hijau: `#237A57` (`--accent`), `#1B6145` (`--accent-hover`), `#E6F4EE` (`--accent-soft`)
  - Forest green admin: `#113C2B` (`--forest`)
  - Badge verdict: Valid (`#ECFDF5` / `#047857`), Hoaks (`#FDF2F8` / `#BE185D`), Belum dapat diverifikasi (`#FFFBEB` / `#92400E`).

---

## 3. Aset Lokal yang Diunduh

Seluruh aset statis dari Figma telah diunduh ke `public/images/` (dan diverifikasi **0** referensi URL sementara `figma.com/api/mcp/asset/` di dalam `src/`):

- `public/images/detect-in-logo.svg` (4.369 byte)
- `public/images/detect-in-mark.svg` (4.379 byte)
- `public/images/hero-left.png` (238.203 byte)
- `public/images/hero-right.png` (251.349 byte)

Ikon antarmuka (search, link, file, shield, check, x, alert, mail, lock, eye, share, download, external-link, refresh, sidebar) diimplementasikan sebagai komponen SVG inline ringan di `src/components/icons.tsx`.

---

## 4. Kepatuhan Keamanan & Kebijakan `AGENTS.md`

- **Tidak ada angka/statistik/laporan fiktif:** Angka statistik Landing Page (`PublicStatsStrip`) dan 4 KPI Dashboard Admin (`counts`) dihitung dari query nyata Supabase (`published-only` anon di publik, JWT/RLS di admin). Jika koneksi DB tidak tersedia, nilai tampil `—`.
- **Tidak ada tombol OAuth palsu:** Tombol GitHub/Google/Apple pada desain Figma `/admin/login` tidak dipasang karena autentikasi admin menggunakan **Supabase Auth Email + Password + allowlist `public.admin_users`** sesuai `AGENTS.md`.
- **Pemisahan penilaian otomatis vs editorial tetap terjaga:** Draft baru tetap `unverified`/`draft`, publikasi tetap memerlukan centang review eksplisit admin, dan `/reports` tetap `published-only`.
- **Aksesibilitas & keamanan:** Skip-link, semantic landmarks, label/kontras WCAG AA, touch target `>= 46px`, `prefers-reduced-motion: reduce`, dan tidak ada perubahan `.env.local`, migrasi DB, atau `commit`/`push`/`deploy`.

---

## 5. Daftar File yang Diubah / Ditambah

### Ditambah
- `public/images/detect-in-logo.svg`
- `public/images/detect-in-mark.svg`
- `public/images/hero-left.png`
- `public/images/hero-right.png`
- `src/components/icons.tsx`
- `src/components/site-chrome.tsx`
- `src/components/site-footer.tsx`
- `src/components/report-actions.tsx`
- `src/components/admin-shell.tsx`
- `remake-ui.md`

### Diubah
- `src/lib/reports/public-repository.mjs` (tambah `getPublicReportStats`)
- `src/lib/reports/public-server.ts` (ekspor `loadPublicStats`)
- `src/app/api/admin/reports/route.ts` (tambah dukungan filter `status=all`, `category`, `q`, dan `counts` KPI)
- `src/app/layout.tsx`
- `src/app/globals.css`
- `src/components/site-header.tsx`
- `src/components/verdict-badge.tsx`
- `src/components/check-form.tsx`
- `src/components/public-reports.tsx`
- `src/components/admin-login-form.tsx`
- `src/components/admin-reports.tsx`
- `src/app/page.tsx`
- `src/app/check/page.tsx`
- `src/app/reports/page.tsx`
- `src/app/reports/[id]/page.tsx`
- `src/app/admin/login/page.tsx`
- `src/app/admin/page.tsx`
- `src/app/admin/[id]/page.tsx`

---

## 6. Hasil Verifikasi Persis

| Perintah | Hasil | Keterangan |
|---|---|---|
| Cek URL Figma sementara di `src/` | **PASS (0 kecocokan)** | Seluruh aset menggunakan file lokal di `public/images/` |
| `npm.cmd run lint` (`eslint .`) | **PASS (exit 0)** | 0 error, 0 warning |
| `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | 0 error |
| `npm.cmd test` (`node --test tests/*.test.mjs`) | **PASS (exit 0)** | **134 tests: 134 pass, 0 fail** |
| `npm.cmd run build` (`next build`) | **PASS (exit 0)** | Next.js `16.4.6` (Turbopack), seluruh route statis dan dinamis berhasil dibangun |
