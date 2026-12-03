# Panduan Migrasi ke Supabase Cloud & Setup Admin

Dokumen ini berisi langkah demi langkah untuk memigrasikan skema database `supabase/migrations/` ke **Supabase Cloud** (tanpa perlu Docker lokal), membuat akun admin, serta menyiapkan environment variables untuk deployment (misalnya Vercel) maupun pengujian lokal langsung ke Cloud.

> **Aturan keamanan:** Jangan pernah menaruh `SUPABASE_SERVICE_ROLE_KEY` (atau `SUPABASE_SECRET_KEY`), `GEMINI_API_KEY`, `TAVILY_API_KEY`, `CHECK_HASH_SECRET`, atau password admin di dalam source code, file dokumentasi, atau repository Git.

---

## 1. Buat Proyek di Supabase Cloud

1. Masuk ke [supabase.com](https://supabase.com) dan buat proyek baru (**New Project**).
2. Pilih region terdekat (misalnya **Singapore** `ap-southeast-1`) dan simpan **Database Password** dengan aman.
3. Tunggu hingga provisioning proyek selesai.

---

## 2. Jalankan Migrasi Database (`0001` – `0009`)

Pilih **salah satu** dari dua cara di bawah ini.

### Cara 1 — Otomatis via Supabase CLI (Direkomendasikan)

Jalankan dari terminal PowerShell di root folder proyek:

1. Login ke Supabase CLI:
   ```powershell
   npx.cmd supabase login
   ```
   *(Ikuti verifikasi token di browser yang terbuka.)*

2. Hubungkan workspace dengan proyek Cloud (ambil `PROJECT_REF` dari URL dashboard `https://supabase.com/dashboard/project/<PROJECT_REF>`):
   ```powershell
   npx.cmd supabase link --project-ref <PROJECT_REF>
   ```
   *(Masukkan Database Password proyek Cloud saat diminta.)*

3. Push seluruh migrasi secara berurutan:
   ```powershell
   npx.cmd supabase db push
   ```
   CLI otomatis menjalankan `0001` hingga `0009` sesuai urutan dan mencatat histori migrasi.

### Cara 2 — Manual via SQL Editor (Tanpa CLI)

Buka **Supabase Dashboard → SQL Editor → New query**, lalu copy-paste isi masing-masing file berikut dan klik **Run** satu per satu **wajib berurutan dari `0001` sampai `0009`**:

1. `supabase/migrations/0001_schema.sql` — Tabel inti (`reports`, `report_sources`, `report_private`, `admin_users`, `report_audit`) dan RLS dasar.
2. `supabase/migrations/0002_access_hardening.sql` — Penguatan RLS, trigger audit, serta izin role.
3. `supabase/migrations/0003_source_provenance.sql` — Kolom provenance sumber dan fungsi `attach_report_candidates`.
4. `supabase/migrations/0004_admin_reports.sql` — RPC admin atomik (`save_report_draft`, `admin_report_action`).
5. `supabase/migrations/0005_check_pipeline.sql` — Skema `private` (`check_jobs`, `check_counters`) dan RPC `reserve_check`, `complete_check`, `fail_check`.
6. `supabase/migrations/0006_web_evidence.sql` — Kolom kutipan web (`excerpt`, `quote_start`, `quote_end`, `content_hash`) dan RPC `reserve_web_search`.
7. `supabase/migrations/0007_web_credit_budget.sql` — Pembaruan batas budget kredit pencarian web.
8. `supabase/migrations/0008_automated_assessment.sql` — Kolom `automated_assessment` di `report_private` dan pembaruan RPC `complete_check`.
9. `supabase/migrations/0009_orchestration_hardening.sql` — Sinkronisasi grup domain multi-label Indonesia (`private.domain_group` + alias `kompas.id`), penghapusan bucket `factcheck-day`, penyelarasan `web-search-day` ke 60 kredit/hari (3/cek), dan `lease_until = 70 seconds`.

> Pastikan setiap eksekusi berakhir dengan `Success. No rows returned` sebelum menjalankan file berikutnya.

---

## 3. Buat Akun Admin & Daftarkan ke Allowlist

Aplikasi mewajibkan akun admin ada di **Supabase Auth** sekaligus terdaftar di tabel `public.admin_users`.

1. Buka **Supabase Dashboard → Authentication → Users**.
2. Klik **Add user → Create new user**.
3. Masukkan email dan password admin yang kuat, lalu centang **Auto Confirm User**.
4. Salin **User UID** (UUID) akun yang baru dibuat.
5. Buka **SQL Editor** dan jalankan query berikut (ganti UUID-nya):
   ```sql
   insert into public.admin_users (user_id)
   values ('TEMPEL_USER_UID_DI_SINI')
   on conflict (user_id) do nothing;
   ```
6. Untuk menambah admin lain di masa depan, ulangi langkah 2–5 untuk akun baru tersebut.
7. Untuk mencabut akses admin sewaktu-waktu:
   ```sql
   delete from public.admin_users
   where user_id = 'UUID_ADMIN_YANG_DICABUT';
   ```

---

## 4. Amankan Pengaturan Auth untuk Produksi

1. Buka **Supabase Dashboard → Authentication → Sign In / Providers**.
2. Nonaktifkan **Allow new users to sign up** agar publik tidak bisa membuat akun Auth sendiri (meskipun tanpa ini pun non-admin tetap ditolak `403` oleh allowlist `admin_users`).
3. Pastikan URL situs produksi (misalnya domain Vercel Anda) ditambahkan ke **Authentication → URL Configuration → Site URL** bila diperlukan.

---

## 5. Ambil API Keys & Isi Environment Variables

Buka **Supabase Dashboard → Project Settings → API**, lalu siapkan variabel berikut di **Vercel (Project Settings → Environment Variables)** atau di `.env.local` (jika ingin mengetes lokal langsung ke Cloud tanpa menyalakan Docker):

```env
# Supabase (dari Project Settings -> API)
NEXT_PUBLIC_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon_public_key>
SUPABASE_SERVICE_ROLE_KEY=<service_role_secret_key>

# Gemini & Tavily (Server-only)
GEMINI_API_KEY=<gemini_api_key>
# Opsional: key cadangan jika key utama terkena rate limit (429) atau gangguan provider
GEMINI_API_KEY_2=
GEMINI_API_KEY_3=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_ANALYSIS_ENABLED=true
TAVILY_API_KEY=<tavily_api_key>
WEB_SEARCH_ENABLED=true

# Fitur Publik & Hash Secret (buat nilai random 64 hex char untuk CHECK_HASH_SECRET)
CHECK_HASH_SECRET=<random_64_hex_characters>
PUBLIC_CHECK_ENABLED=true
PUBLIC_URL_CHECK_ENABLED=true

# Namespace budget & header IP proxy (opsional)
CHECK_BUDGET_NAMESPACE=public-v1
# Di Vercel, dapat diisi header IP tepercaya dari platform (mis. x-real-ip), atau kosongkan untuk bucket default
CHECK_TRUSTED_IP_HEADER=
```

> **Cara cepat generate `CHECK_HASH_SECRET` acak** di PowerShell:
> ```powershell
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## 6. Verifikasi Setelah Setup

1. Jalankan aplikasi (atau buka domain deployment) dan akses `/api/health` → pastikan mengembalikan `200 {"ok":true,"service":"cekfakta","mode":"integrated"}`.
2. Buka `/admin/login` dan masuk dengan akun admin yang sudah didaftarkan ke `public.admin_users`.
3. Uji pembuatan/publikasi laporan di `/admin` serta cek klaim di `/check` atau halaman utama (`/`).
4. Jika sebelumnya menggunakan Supabase Docker lokal dan ingin menghemat RAM laptop saat memakai Cloud:
   ```powershell
   npx.cmd supabase stop
   & "$env:LOCALAPPDATA\Programs\DockerDesktop\DockerCli.exe" -Shutdown
   wsl --shutdown
   ```
