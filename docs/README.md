# TEST-SKILL

**Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan**
Dinas Kesehatan Kabupaten Kutai Kartanegara

Aplikasi web multi-pengguna (multi-user) tiga peran untuk mengelola dan melaksanakan uji
keterampilan SDM Kesehatan: Peserta, Penguji, dan Superadmin.

**Arsitektur (tanpa Vercel, tanpa Netlify, tanpa server Node):**

| Komponen | Teknologi | Lokasi |
| --- | --- | --- |
| Hosting aplikasi | **GitHub Pages** (statis) | `index.html`, `assets/css/style.css`, `assets/js/app.js`, `assets/js/` |
| Backend + database | **Neon PostgreSQL** (fungsi PL/pgSQL `ts_*`) | `api/db/backend.sql` |
| Alat CLI (dijalankan di komputer Anda) | Node.js 18+ | `api/` |

Frontend memanggil fungsi backend langsung di Neon melalui
`@neondatabase/serverless` (HTTP driver). Seluruh pemeriksaan peran (RBAC),
sesi, dan audit **dijalankan di dalam database**, sehingga frontend statis di
GitHub Pages dapat memakai backend Neon dengan aman.

---

## Fitur Utama

### Semua Peran
- Halaman pembuka (splash) dengan animasi logo, otomatis masuk ke halaman login setelah 3 detik.
- Halaman login: username/kata sandi, tampilkan/sembunyikan kata sandi, pesan kesalahan yang jelas,
  pembatasan percobaan login (berbasis audit log), **tanpa** pendaftaran mandiri.
- Login pertama / setelah reset **wajib mengganti kata sandi** (dipaksakan di fungsi backend).
- Sesi berbasis token yang disimpan pada tabel `app_sessions` di Neon (masa berlaku 8 jam);
  perubahan kata sandi menaikkan `token_version` sehingga sesi lama tidak berlaku.
- UI responsif penuh (desktop, laptop, tablet, Android, iPhone) dengan tema
  Healthcare Government Premium.

### Peserta
- Dashboard: avatar, nama, NIP/NIK, profesi, unit kerja, jumlah skill per status,
  kelengkapan biodata, jadwal terdekat, ringkasan hasil.
- Biodata Saya: seluruh kolom wajib (nama, NIK, tempat/tanggal lahir, jenis kelamin,
  profesi, jabatan, unit kerja, HP, email; NIP opsional) + unggah avatar
  (JPG/JPEG/PNG, maksimal 2 MB, disimpan sebagai `file_blobs` di Neon).
- Daftar Skill (read-only) dengan jadwal ujian, dan Hasil Ujian beserta rincian
  komponen nilai (bobot 20/20/40/20 default).

### Penguji
- Dashboard penguji, daftar peserta uji (hanya yang ditugaskan kepadanya).
- Penetapan skill + jadwal (dapat diubah sebelum ujian selesai; mendukung uji ulang).
- Pelaksanaan penilaian: indikator per kompetensi (checklist), nilai per komponen
  dengan validasi 0..nilai maksimal, simpan draf, dan finalisasi (atomik; hasil
  otomatis tersinkron ke akun peserta; nilai TERKUNCI setelah finalisasi).
- Koreksi nilai HANYA setelah diotorisasi Superadmin beserta alasan resmi.

### Superadmin
- Dashboard eksekutif dengan grafik (Chart.js).
- Manajemen Akun tiga peran (CRUD, reset kata sandi, aktivasi, soft/hard delete).
- Master Data Skill + komponen kompetensi per skill (bobot, nilai maksimal, urutan).
- Master Data Kompetensi + indikator (checklist langkah penilaian).
- Manajemen Ujian: penugasan penguji-peserta, jadwal & pemantauan, otorisasi koreksi nilai.
- Manajemen Hasil: daftar, detail, riwayat koreksi.
- Laporan & Rekapitulasi (8 jenis) + ekspor CSV/XLSX (ekspor khusus Superadmin).
- Audit Log seluruh aktivitas penting + Pengaturan Sistem.

---

## Struktur Repositori

```
index.html              Halaman aplikasi (GitHub Pages langsung membuka ini)
assets/css/style.css               Tema Healthcare Government Premium
assets/js/app.js               Logika UI tiga peran
assets/js/config.js            SATU-SATUNYA berkas yang diedit: DATABASE_URL ts_app
assets/js/neon-client.mjs      Klien Neon (HTTP driver resmi)
assets/js/vendor/neon-driver.mjs      Pustaka @neondatabase/serverless (dibundel, v1.2.2)
assets/js/app-api.js           Dispatcher endpoint /api/* -> pemanggilan fungsi ts_*
assets/js/vendor/xlsx.min.js          Pustaka SheetJS untuk ekspor XLSX di peramban
.nojekyll               Wajib: agar GitHub Pages menyajikan folder js/
api/                    Alat CLI (jalankan di komputer, bukan di hosting)
  db/schema.sql         Skema 20 tabel
  db/backend.sql        SELURUH LOGIKA BISNIS (fungsi PL/pgSQL ts_*)
  db/migrate.js         Membuat skema + fungsi backend
  db/seed.js            Peran, pengaturan awal, bootstrap superadmin (opsional)
  db/create-superadmin.js  Membuat/reset akun superadmin pertama
  db/create-app-role.js Membuat peran TERBATAS ts_app untuk frontend
  lib/                  Helper kecil untuk CLI (env, db, security)
docs/                   Panduan (Mulai Cepat, Deployment, Neon, Superadmin, Testing)
```

---

## Mulai Cepat (Ringkas)

Panduan lengkap langkah demi langkah: **[docs/MULAI-CEPAT-DEPLOY.md](MULAI-CEPAT-DEPLOY.md)**.

1. Buat project & database di [neon.com](https://neon.com), salin **connection string**.
2. Di komputer: `cd api` -> `cp .env.example .env` (isi `DATABASE_URL` owner) ->
   `npm install` -> `npm run migrate` -> `npm run seed` ->
   `npm run superadmin -- --username admin` -> `npm run approle -- --write`.
3. Commit & push seluruh repositori ke GitHub, aktifkan **GitHub Pages** (branch `main`, root).
4. Buka `https://<username>.github.io/<repo>/` dan login dengan kata sandi sementara
   superadmin yang tampil sekali di terminal.

## Keamanan (Penting)

- Frontend memakai kredensial **peran terbatas `ts_app`** (dibuat `npm run approle`):
  peran ini TIDAK punya hak akses langsung ke tabel apa pun; hanya boleh mengeksekusi
  fungsi backend `ts_*` yang memvalidasi sesi, peran, dan kepemilikan data di dalam
  database. Nilai `DATABASE_URL ts_app` ada di sisi klien - risiko ini sudah dimitigasi
  dengan model hak akses tersebut. **Jangan pernah** menempel DATABASE_URL owner di `assets/js/config.js`.
- Kata sandi disimpan sebagai hash bcrypt (`pgcrypto`); tidak pernah ada di log/audit.
- Audit trail lengkap ditulis di dalam transaksi fungsi backend.

Dokumen lain: [DEPLOYMENT.md](DEPLOYMENT.md) - [NEON-SETUP.md](NEON-SETUP.md) -
[SUPERADMIN-ACCESS.md](SUPERADMIN-ACCESS.md) - [TESTING-CHECKLIST.md](TESTING-CHECKLIST.md).

- PETUNJUK-IMPORT-CSV.md             Panduan fitur Upload Massal CSV & Foto Massal (ZIP)
- LAPORAN-PERUBAHAN-IMPORT-CSV.md     Laporan perubahan fitur impor massal
