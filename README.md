# TEST-SKILL

**Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan**
Dinas Kesehatan Kabupaten Kutai Kartanegara

Aplikasi web multi-pengguna tiga peran untuk mengelola dan melaksanakan uji keterampilan
SDM Kesehatan: **Peserta, Penguji, dan Superadmin**.

Arsitektur: **frontend statis di GitHub Pages** + **backend PL/pgSQL di dalam Neon PostgreSQL**
(seluruh autentikasi, sesi, hak akses, dan audit dieksekusi di server database) + alat CLI
untuk migrasi dan provisioning akun.

---

## Fitur Utama

### Semua Peran
- Halaman pembuka (splash) dengan animasi logo, otomatis masuk ke halaman login setelah beberapa detik.
- Halaman login: username/kata sandi, tampilkan/sembunyikan kata sandi, pesan kesalahan yang jelas,
  pembatasan percobaan login (berbasis audit log), **tanpa** pendaftaran mandiri.
- Login pertama / setelah reset **wajib mengganti kata sandi** (dipaksakan di backend).
- Sesi **server-side** pada tabel `app_sessions` (kedaluwarsa + `token_version`); peramban hanya
  membawa token melalui cookie `Secure; SameSite=Strict`. **localStorage/sessionStorage tidak dipakai.**
- RBAC diverifikasi **di dalam database** (`_ts_ctx`/`_ts_check_role`) — tidak dapat dilewati dari frontend.
- UI responsif penuh (desktop, laptop, tablet, Android, iPhone) dengan tema Healthcare Government Premium.

### Peserta
- Dashboard: avatar, nama, NIP/NIK, profesi, unit kerja, jumlah skill per status,
  kelengkapan biodata, jadwal terdekat, ringkasan hasil.
- Biodata Saya: seluruh kolom wajib (nama, NIK, tempat/tanggal lahir, jenis kelamin, profesi,
  jabatan, unit kerja, HP, email; NIP opsional) + unggah avatar (JPG/JPEG/PNG, maksimal 2 MB).
- Daftar Skill (read-only): skill, kategori, deskripsi, penguji, jadwal, status
  (Belum Diuji → Sedang Diuji → Selesai → Perlu Uji Ulang).
- Hasil Ujian (read-only): total skor, standar kelulusan, status Kompeten / Belum Kompeten /
  Perlu Uji Ulang, catatan penguji, rincian skor per komponen.
- Tanpa unduh/unggah/cetak/ekspor/hapus; hanya melihat data miliknya sendiri.

### Penguji
- Dashboard statistik tugas dan progres penilaian terbaru.
- Peserta Uji: daftar peserta **yang ditugaskan kepadanya** (pencarian + filter), detail biodata,
  avatar, skill, dan riwayat penilaian.
- Penetapan Skill: pilih peserta, centang skill, tetapkan tanggal per skill, lokasi & catatan;
  dapat diubah selama ujian belum selesai.
- Daftar Kompetensi (read-only): kompetensi master, indikator, bobot, standar kelulusan.
- Pelaksanaan Penilaian: mulai sesi ujian, checklist indikator per komponen, nilai numerik per
  komponen, catatan, rekomendasi, **simpan draf**, dan **finalisasi** (transaksi database; hasil
  terkunci otomatis dan tersinkron ke akun peserta).
- Koreksi hanya dimungkinkan setelah Superadmin mengotorisasi (dengan alasan resmi); seluruh
  perubahan tercatat di Audit Log.
- Tanpa aksi ekspor; hanya mengakses peserta yang ditugaskan.
- Profil Pelamar (read-only): melihat kartu profil pelamar (foto pasfoto rasio 4x6 cm, nama +
  gelar, profesi, formasi, unit penempatan), pencarian & filter, dan popup biodata lengkap
  (identitas, pendidikan, profesi/STR, pendaftaran). Tanpa hak tambah/ubah/hapus.

### Superadmin
- Dashboard eksekutif: total peserta/penguji/skill, distribusi kompeten/belum kompeten/perlu uji
  ulang, persentase penyelesaian, grafik interaktif, aktivitas terbaru.
- Manajemen Akun: CRUD ketiga peran, kata sandi sementara (tampil sekali), reset kata sandi,
  aktivasi/nonaktivasi, hapus (soft delete bila ada riwayat ujian), pencarian & pagination.
- Master Data Skill: CRUD + komponen kompetensi per skill (bobot, nilai maksimal, urutan; total
  bobot wajib 100%) + standar kelulusan per skill.
- Master Data Kompetensi: CRUD + indikator (checklist langkah, standar, urutan).
- Manajemen Ujian: penugasan penguji-peserta, jadwal & pemantauan, otorisasi koreksi dengan alasan.
- Manajemen Hasil: seluruh hasil dengan filter, detail rinci, dan **ekspor Excel / CSV / PDF /
  Cetak (khusus Superadmin)**.
- Laporan & Rekapitulasi: **8 jenis laporan** + ekspor lengkap.
- Audit Log: seluruh aktivitas penting dengan pelaku, peran, data lama/baru, waktu, IP —
  hanya Superadmin yang dapat mengakses.
- Profil Pelamar: kelola biodata lengkap pelamar (tambah, ubah, hapus, unggah/ganti foto
  pasfoto 4x6 cm, pratinjau sebelum simpan, pencarian & filter). Data tersimpan permanen di
  tabel applicant_profiles; foto di file_blobs dan hanya tampil bagi Penguji/Superadmin.

---

## Fitur Skill Test Pelamar (Seleksi SDM Kesehatan) - BARU

Modul penilaian **Skill Test pelamar** untuk seleksi Tenaga Medis dan Tenaga Kesehatan
Kabupaten Kutai Kartanegara (menu "Skill Test Pelamar" untuk Penguji & Superadmin):

- **Satu pelamar dinilai maksimal 3 penguji** per jenis/kategori test (trigger database
  menolak penguji ke-4; constraint UNIQUE menolak penugasan ganda).
- **Lembar penilaian TERPISAH per penguji** (`skilltest_scores`, unik per kombinasi
  pelamar + jenis test + penguji): input penguji tidak pernah menimpa penguji lain.
- **Penyimpanan aman konkurensi**: lembar dikunci `SELECT ... FOR UPDATE`, item nilai
  unik per komponen, dan rekap dihitung ulang secara atomik - teruji 3 penguji
  menyimpan secara bersamaan (5 ronde + 18 penyimpanan paralel) tanpa konflik.
- **Kalkulasi otomatis**: total tiap penguji = SUM(Nilai/Maks x Bobot); nilai
  rata-rata pelamar = Total Nilai Seluruh Penguji yang FINALISASI / **Jumlah Penguji
  yang Telah Finalisasi** (bukan jumlah penugasan). Draf tidak ikut dihitung.
  Contoh: (85+90)/2 = 87,5 saat baru 2 penguji finalisasi; 255/3 = 85 saat 3 penguji.
- **Status**: Belum Dinilai -> Sedang Dinilai -> Sebagian Penguji Selesai ->
  Seluruh Penguji Selesai; label **FINAL/Sementara** pada rata-rata; hasil akhir
  (Kompeten/Belum Kompeten) dihitung saat final. Superadmin dapat menetapkan
  **FINAL manual** dengan alasan (tercatat di Audit Log) sesuai ketentuan panitia.
- **Pelaksanaan resmi WITA (Asia/Makassar)**: tanggal, jam mulai/selesai, lokasi,
  ruangan dikelola Superadmin dan otomatis tampil di lembar penguji, rekap, dan PDF.
- **Laporan PDF individual per penguji** (Berita Acara / Lembar Hasil Penilaian
  Skill Test, A4): kop instansi + identitas pelamar (A), pelaksanaan (B), penguji (C),
  rincian komponen dan nilai (D), kesimpulan (E), area tanda tangan basah (F).
  Draf dicetak berwatermark **SEMENTARA**. Nama file otomatis:
  `SKILLTEST_<NamaPelamar>_<NamaPenguji>.pdf`. Seluruh isi diambil langsung dari
  database (tanpa data diketik ulang); dapat diunduh dan dicetak di semua perangkat.
- **Hak akses diterapkan di backend (di dalam database)**: penguji hanya dapat
  membuka/mengubah lembar miliknya sendiri; Superadmin melihat semua, mengelola
  penugasan/pelaksanaan/instrumen, mengotorisasi koreksi dengan alasan, dan
  mengekspor rekapitulasi (CSV/Excel).
- **Instrumen penilaian** per jenis test (komponen + indikator + bobot + nilai
  maksimal; total bobot aktif harus 100) dikelola Superadmin. Komponen yang sudah
  dipakai dalam penilaian dikunci untuk menjaga integritas nilai tersimpan.

Migrasi modul: `api/db/skilltest-applicant-scoring.sql` (idempoten, dijalankan oleh
`npm run migrate`; menambah 7 tabel `skilltest_*` + 18 fungsi backend `ts_skilltest_*`).

---

## Struktur Proyek

```
/
├── index.html                # SATU-SATUNYA entry point HTML (splash, login, kerangka aplikasi)
├── assets/
│   ├── css/
│   │   └── style.css         # Seluruh styling (tema Healthcare Government Premium, responsif)
│   ├── js/
│   │   ├── app.js            # Entry point JavaScript frontend (logika UI tiga peran)
│   │   ├── app-api.js        # Dispatcher endpoint → fungsi backend ts_* (token via cookie aman)
│   │   ├── config.js         # SATU-SATUNYA berkas konfigurasi: DATABASE_URL peran ts_app
│   │   ├── neon-client.mjs   # Jembatan koneksi Neon (driver resmi via HTTPS)
│   │   └── vendor/
│   │       ├── neon-driver.mjs  # @neondatabase/serverless (vendored)
│   │       └── xlsx.min.js      # Library ekspor Excel (vendored)
│   └── images/
│       ├── logo.png          # Logo aplikasi
│       └── favicon.ico       # Favicon
├── backend/
│   └── README.md             # Dokumentasi arsitektur backend (PL/pgSQL di Neon)
├── api/                      # Backend tooling (dijalankan owner di komputer lokal)
│   ├── db/
│   │   ├── schema.sql        # Skema dasar (relasi, FK, index, constraint)
│   │   ├── backend.sql       # Fungsi backend ts_* (auth, sesi, RBAC, CRUD, audit)
│   │   └── applicant-profiles.sql # Fitur Profil Pelamar (tabel + fungsi ts_applicant_*)
│   │   ├── migrate.js        # npm run migrate (idempotent)
│   │   ├── seed.js           # npm run seed (3 peran + pengaturan default)
│   │   ├── create-superadmin.js  # npm run superadmin (buat/reset akun superadmin)
│   │   ├── activate-superadmin.js # npm run activate (aktifkan penuh akun superadmin)
│   │   └── create-app-role.js    # npm run approle (peran terbatas ts_app → config.js)
│   ├── lib/                  # env, db, security (dipakai alat CLI)
│   ├── package.json
│   └── .env.example          # DATABASE_URL owner (tidak ikut di-push)
├── docs/                     # Panduan Neon, deployment, checklist pengujian
├── CNAME                     # Domain: testskill.mukminnasri.com (GitHub Pages)
└── README.md
```

## Teknologi
- **Frontend**: HTML5 + CSS3 + Vanilla JS (ES6+), CSS/JS terpisah dari HTML, Chart.js via CDN.
- **Backend**: PL/pgSQL di Neon PostgreSQL (SECURITY DEFINER, sesi & RBAC di dalam database).
- **Koneksi**: driver resmi `@neondatabase/serverless` (HTTPS ke endpoint SQL Neon).
- **Alat CLI**: Node.js 18+, `pg`, `bcryptjs`.
- **Database**: Neon PostgreSQL — 21 tabel (termasuk applicant_profiles), UUID, foreign key, unique constraint, soft delete,
  trigger `updated_at`, indeks, ekstensi `pgcrypto`.
- **Keamanan**: hash bcrypt (`$2a$`) diverifikasi di database, peran DB terbatas `ts_app`
  (tanpa hak tabel, hanya EXECUTE fungsi berpagu peran), validasi ganda, parameterized query
  (anti SQL injection), escaping output (anti XSS), cookie `Secure; SameSite=Strict`,
  audit trail lengkap di tabel `audit_logs`.

## Mulai Cepat

1. **Neon PostgreSQL** — ikuti [docs/NEON-SETUP.md](docs/NEON-SETUP.md): buat proyek Neon, salin
   `DATABASE_URL` owner, lalu dari folder `api/`:
   ```
   npm install
   npm run migrate        # 21 tabel + seluruh fungsi backend ts_* (idempotent)
   npm run seed           # 3 peran + pengaturan default
   npm run superadmin -- --username superadmin --password 'KataSandiKuat1!'
   npm run activate -- superadmin
   npm run approle -- --write   # peran ts_app; URL otomatis ditulis ke assets/js/config.js
   ```
2. **Frontend** — commit & push (termasuk `assets/js/config.js` yang sudah berisi URL `ts_app`).
   GitHub Pages mendeploy otomatis ke domain di `CNAME`.
3. **Uji sebelum go-live** — ikuti [docs/TESTING-CHECKLIST.md](docs/TESTING-CHECKLIST.md).

## Catatan Keamanan Penting
- `assets/js/config.js` **hanya boleh** berisi URL peran `ts_app`. **Jangan pernah** menempel
  `DATABASE_URL` owner dari Neon Console di file frontend — itu membuka seluruh database kepada
  setiap pengunjung situs.
- Peran `ts_app` tidak memiliki hak akses tabel apa pun; seluruh pemeriksaan peran, sesi, dan
  audit dilakukan **di dalam** fungsi database (lihat [backend/README.md](backend/README.md)).
- Tidak ada data contoh/palsu yang disisipkan otomatis: seed hanya membuat 3 peran, pengaturan
  default, dan superadmin pertama.
- Kata sandi tidak pernah tampil pada tabel/log; kata sandi sementara hanya tampil sekali.
- Tidak ada `localStorage`/`sessionStorage`: data aplikasi seluruhnya berada di Neon PostgreSQL.

## Impor Massal Profil Pelamar (Superadmin)

- Halaman Profil Pelamar -> **Upload Massal CSV**: template resmi 30 kolom,
  pratinjau + validasi, kebijakan duplikat (lewati/perbarui), laporan hasil.
- **Foto Massal (ZIP)**: pasangkan foto berdasarkan nama berkas = nomor registrasi.
- Panduan: `docs/PETUNJUK-IMPORT-CSV.md`; migrasi: `api/db/applicant-import.sql`
  (Neon SQL Editor atau `npm run migrate`). Lihat `docs/LAPORAN-PERUBAHAN-IMPORT-CSV.md`.
