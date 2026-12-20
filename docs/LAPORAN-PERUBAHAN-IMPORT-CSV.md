# Laporan Perubahan — Fitur Impor Massal CSV Profil Pelamar

**Platform:** TEST-SKILL — Dinas Kesehatan Kabupaten Kutai Kartanegara
**Tanggal:** 20 Desember 2026
**Versi lengkap:** `Laporan-Perubahan-Import-CSV-Profil-Pelamar.docx` (folder download)

## 1. Ringkasan
Ditambahkan fitur **Upload Massal CSV** (Superadmin saja) pada menu Profil
Pelamar: impor ratusan biodata pelamar melalui satu berkas CSV dengan
pratinjau, validasi otomatis dua lapis (peramban + database), pencegahan
duplikat berbasis NIK / nomor registrasi / nama+tanggal lahir, kebijakan
**lewati** atau **perbarui** dengan pratinjau perubahan, impor per batch 200
baris, serta **laporan hasil impor** yang dapat diunduh (termasuk daftar data
gagal berisi nomor baris dan alasan). Fitur pendamping **Foto Massal (ZIP)**
memasangkan foto ke profil berdasarkan nama berkas = nomor registrasi, dengan
konfirmasi khusus sebelum menimpa foto lama. Fitur input manual, edit, hapus,
pencarian, filter, kartu, dan popup detail tidak diubah.

## 2. Berkas
**Baru:** `api/db/applicant-import.sql` (migrasi idempoten), `assets/js/import-utils.js`,
`assets/js/vendor/jszip.min.js`, `assets/templates/template-impor-profil-pelamar.csv`,
`docs/PETUNJUK-IMPORT-CSV.md`.
**Diubah:** `assets/js/app.js` (2 tombol + 2 modal baru), `assets/js/app-api.js`
(2 endpoint `/api/applicants/import-check` dan `/api/applicants/import`, khusus
Superadmin), `assets/css/style.css`, `index.html` (2 script tag),
`api/db/migrate.js`, `docs/TESTING-CHECKLIST.md`.
**Tidak diubah:** config.js, backend.sql, schema.sql, semua fungsi dan data lama,
sistem login/peran, desain utama platform.

## 3. Database
Migrasi **aditif dan idempoten** — tanpa tabel baru, tanpa perubahan kolom:
- 6 fungsi backend SECURITY DEFINER: `ts_applicant_import_check`,
  `ts_applicant_import_apply`, `_ts_import_body`, `_ts_import_norm_date`,
  `_ts_import_old_snapshot`, `_ts_import_new_snapshot`;
- 1 indeks: `ix_applicant_profiles_regno` (registration_number);
- diakhiri `ts_grant_app_role()` (REVOKE PUBLIC + GRANT EXECUTE ke `ts_app`);
- audit: `APPLICANT_IMPORTED`, `APPLICANT_UPDATED`, `APPLICANT_IMPORT` (ringkasan).

## 4. Mekanisme Impor
1. Template CSV resmi 30 kolom diunduh dari aplikasi (tanpa baris contoh).
2. Parser CSV di peramban: delimiter otomatis (`,` `;` tab), kutip RFC4180,
   BOM, NIK/nomor HP **selalu teks** (nol depan aman).
3. Header tidak sesuai → **ditolak** dengan daftar kolom kurang/asing.
4. Validasi: nama wajib; NIK 16 digit; email & HP sesuai format; tanggal
   `YYYY-MM-DD` (DD/MM/YYYY diterima, 31/02 ditolak); tahun lulus 1960–2100;
   IPK 0–4 (koma diterima); panjang kolom; formasi/unit tak dikenal diberi
   peringatan (tetap dapat disimpan).
5. Duplikat: NIK → nomor registrasi → nama+TTL; duplikat dalam berkas hanya
   memproses baris pertama (dengan pengambilalihan bila baris pertama invalid).
6. Kebijakan: **Lewati** (default) / **Perbarui** — pembaruan hanya setelah
   Superadmin melihat daftar kolom yang berubah; foto & pembuat data tidak
   pernah tersentuh.
7. Impor per batch 200 baris; subtransaksi per baris di database — baris gagal
   dilaporkan tanpa menggagalkan baris lain (transparan, tercatat audit).
8. Laporan: jumlah total/ditambahkan/diperbarui/dilewati/gagal + unduh CSV
   laporan & data gagal (tahan formula injection).

## 5. Keamanan
- Tombol hanya Superadmin; endpoint menuntut sesi + peran Superadmin (403 di
  dispatcher, TS403 di database, TS401 tanpa token); Penguji/Peserta ditolak.
- Validasi ulang **di dalam database** untuk setiap baris sebelum menyimpan.
- Batas: CSV ≤ 1000 baris / 2 MB; ZIP ≤ 500 foto / 50 MB; foto ≤ 2 MB; tipe
  berkas dibatasi.
- Tanpa localStorage; berkas sementara hanya di memori peramban; pesan galat
  tidak mengekspos data sensitif.

## 6. Hasil Pengujian
| Lapisan | Cakupan | Hasil |
|---|---|---|
| Validasi SQL (libpg_query) | seluruh statement + 6 badan PL/pgSQL baru; 17 fungsi lama sebagai pembanding | PASS |
| Unit `import-utils.js` (Node) | parser, header, validasi, nol depan, tanggal, duplikat, formula injection, laporan | **35/35 PASS** |
| E2E Chromium (UI asli + stub backend) | template, penolakan header, pratinjau, kebijakan lewati/perbarui, konfirmasi, laporan, foto ZIP (cocok/tak cocok/__MACOSX/konfirmasi timpa), unduh laporan | **41/41 PASS** |
| Responsivitas | tangkapan layar 1366 / 820 / 390 px | PASS |
| Verifikasi produksi (pasca-migrasi) | `verify-import-prod.js`: fungsi ada, EXECUTE 6/6, TS401 tanpa sesi, akses tabel ditolak | dijalankan setelah Langkah 1 |

UAT produksi: checklist **15 butir** pada `docs/TESTING-CHECKLIST.md`.

## 7. Penerapan
1. **Neon SQL Editor** (database `neondb`, branch main): tempel & Run
   `api/db/applicant-import.sql` (lihat folder `TERAPKAN-IMPORT-CSV/`).
2. Push frontend ke GitHub Pages → Ctrl+Shift+R.
3. Verifikasi `verify-import-prod.js` + uji tombol Superadmin.
Detail: `TERAPKAN-IMPORT-CSV/CARA-TERAPKAN.md`.
