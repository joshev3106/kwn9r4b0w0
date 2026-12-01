# AI-02 — penilaian otomatis dan publikasi laporan

Pengguna meminta hasil pemeriksaan langsung dengan penilaian Valid/Hoaks bila bukti memadai. Persetujuan admin berlaku untuk kumpulan laporan publik. Ini menggantikan kebijakan AI-01 yang memaksa semua hasil pengguna menjadi unverified. Status dan bukti akhir tetap pada TASKS.md/docs/09.

## Perilaku

Penyederhanaan FE-03: hasil mengutamakan arahan **Jangan sebarkan dulu** (unverified), **Jangan sebarkan** (hoax), atau **Ada bukti yang mendukung** (valid, tetap periksa sumber/tanggal sebelum membagikan). Badge fakta tetap terlihat; alasan/quote/batasan/status draft bisa dibuka lewat **Lihat alasan dan sumber**. Ini tidak membuat tidak ditemukannya bukti menjadi hoaks, tidak menambah verdict, dan tidak mengubah API/model/database.

- Form check menampilkan **Penilaian otomatis**: Valid, Hoaks, atau Belum dapat diverifikasi, disertai alasan dan kutipan. Tanpa bukti cukup tidak memaksakan pilihan biner.
- Semua kiriman yang berhasil tetap disimpan sebagai draft privat. `reports.verdict` adalah hasil editorial, awalnya unverified; `report_private.automated_assessment` menyimpan penilaian otomatis secara terpisah.
- API check mengembalikan `verdict` penilaian otomatis, `assessmentType: automated`, dan `reviewStatus: draft`. Ini tidak mengizinkan pembacaan draft lewat API/halaman reports.
- Admin melihat penilaian otomatis dan bukti, menentukan hasil tinjauan editorial, menyimpan, lalu memberikan persetujuan publikasi. Tidak menyalin verdict model langsung menjadi izin publish. Publik tetap hanya membaca published.

## Aturan bukti

`src/lib/analysis/automated-assessment.mjs` menghitung hasil dari perbandingan isi sumber, bukan field verdict/confidence model:

1. Hanya isi sumber web dengan quote unik asli, span dan hash yang cocok dapat dipakai. Metadata ClaimReview, snippet, URL dan reputasi domain tidak cukup.
2. Comparator harus menyatakan **coverage full**: seluruh klaim, angka, satuan dan subklaim tercakup oleh kutipan. Bukti satu bidang tidak membuktikan klaim gabungan tiga bidang. Context pelaku/waktu/lokasi/peristiwa harus matches; unknown/differs belum cukup.
3. Tahun klaim harus ada pada teks sumber; tahun lain di quote menyebabkan sumber tidak lolos gate. Angka selain tahun pada klaim yang didukung harus ada pada quote pendukung. Quote yang menyanggah dapat berisi nilai berbeda.
4. Minimal dua kelompok domain dengan quote yang memenuhi syarat dan searah. Subdomain dikelompokkan berdasarkan dua label terakhir; konservatif untuk co.id/go.id. Ini bukan jaminan dua penerbit independen. Domain grouping membantu menghindari satu host dihitung berulang, tidak menentukan kebenaran.
5. Bila quote relevan mendukung dan menyanggah, hasil unverified; sanggahan parsial/berkonteks belum lengkap juga memblokir label tegas selama tidak jelas beda konteks. Jika hanya sebagian konteks/bukti atau satu kelompok sumber, juga unverified.

Hubungan/coverage/context masih inferensi Gemini terhadap teks yang diberikan. Guard mekanis tidak membuktikan akurasi semantik, independensi penerbit, atau bebas prompt injection. Label ini selalu **penilaian otomatis yang dapat dikoreksi**, bukan laporan editorial final. Admin tetap memeriksa sumber dan atribusi sebelum publish. Tidak menjanjikan semua klaim akan mendapat Valid/Hoaks.

## Persistensi dan cache

Migrasi additive `0008_automated_assessment.sql` lokal menambah JSONB privat dan mengganti wrapper complete_check. Validasi enum/policy/citation minimum terjadi sebelum commit. Penilaian, report editorial unverified/draft, sumber, audit dan preview cache disimpan satu transaksi melalui lease service-only lama. Preview boleh valid/hoax, tetapi row reports tetap draft. Cache mengembalikan penilaian yang sama; edit/publikasi report tetap membatalkan reuse lewat versi lama.

Policy HMAC baru: check-v3-assessment-web atau check-v3-assessment-metadata. Hasil lama yang selalu unverified tidak menutupi penilaian baru; subject/global/web budget tidak direset. Tarif/provider/deadline/2 Gemini per check tetap seperti DATA-04. Tidak billing/deploy/reset akun/cloud.

## Pengujian

- Unit: tiga verdict, konflik, metadata, subdomain, partial/unknown/differs, angka/tahun berbeda, span/hash/quote/ID palsu, penilaian caller diabaikan saat persist.
- SQL: preview Valid/Hoaks tersimpan dan cached, editorial tetap unverified/draft, assessment privat dan laporan tidak terbaca anon, sumber palsu/tidak cukup ditolak.
- Browser: fixture berlabel fiktif untuk tiga label melalui cache DB; quote/badge/axe mobile; admin melihat assessment berbeda dari hasil tinjauan editorial, tombol publish tetap perlu review. Fixture dibersihkan.
- Opt-in `npm.cmd run test:web-live -- --level2`: klaim spesifik 18% siswa Indonesia mencapai Level 2 matematika PISA 2022; bukan nilai hardcode hasil. Run menggunakan pencarian/Gemini nyata, bukan fixture; draft probe dihapus.
- `--atomic` menggunakan klaim skor 366 dan `--level2-refute` hipotesis salah 100% khusus pengujian. Tidak memaksa ekspektasi verdict agar probe lulus. Semua hasil/keterbatasan dicatat docs/09.

Referensi primer contoh PISA: [OECD, Indonesia Country Note](https://www.oecd.org/en/publications/pisa-2022-results-volume-i-and-ii-country-notes_ed6fbcc5-en/indonesia_c2e1ae0e-en.html). Halaman ini bukan hardcoded evidence pada aplikasi; sumber tetap dicari dan dibaca saat proses.
