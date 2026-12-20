# Laporan Perubahan — Menu Profil Pelamar

**Platform:** TEST-SKILL — Platform Pengelolaan dan Pelaksanaan Uji Keterampilan SDM Kesehatan
**Dinas Kesehatan Kabupaten Kutai Kartanegara**
**Tanggal:** 20 Desember 2026
**Lingkup:** Penambahan menu **Profil Pelamar** untuk akun **Superadmin** (kelola) dan **Penguji** (lihat saja), tanpa mengubah fitur, alur, desain utama, database, mekanisme login, dan struktur peran yang sudah berjalan.

---

## 1. Ringkasan

Fitur Profil Pelamar menambahkan satu menu baru pada sidebar Penguji dan Superadmin. Superadmin menginput dan mengelola biodata lengkap pelamar (identitas, pendidikan, profesi/STR, informasi pendaftaran) beserta foto pasfoto rasio 4×6 cm; Penguji dapat melihat seluruh kartu profil dan membuka popup detail dalam mode read-only. Akun Peserta tidak memiliki menu, tidak dapat mengakses halaman melalui URL langsung, dan seluruh endpoint API (termasuk pembacaan foto) menolak aksesnya. Data tersimpan permanen di database Neon PostgreSQL yang sudah dipakai platform (tabel baru `applicant_profiles`; foto pada tabel `file_blobs` yang sudah ada). Tidak ada data dummy di produksi; tabel dibuat kosong.

Arsitektur yang berlaku tidak berubah: frontend statis + fungsi backend PL/pgSQL (`ts_*`) di Neon, RBAC divalidasi **di dalam database** (`_ts_ctx`/`_ts_check_role`), sesi server-side pada `app_sessions`, tanpa localStorage.

---

## 2. Berkas yang Ditambahkan / Diubah

### 2.1 Ditambahkan (1 berkas baru)

| Berkas | Isi |
| --- | --- |
| `api/db/applicant-profiles.sql` | Migrasi fitur: tabel `applicant_profiles` + 3 indeks + trigger `updated_at` + 11 fungsi backend (`ts_applicants_list`, `ts_applicants_filters`, `ts_applicant_get`, `ts_applicant_create`, `ts_applicant_update`, `ts_applicant_delete`, `ts_applicant_photo_upload`, `ts_applicant_photo_read`, helper `_ts_photo_url`, `_ts_applicant_body`, `_ts_applicant_validate`). Seluruh fungsi `SECURITY DEFINER` dengan validasi sesi/peran di dalam database; diakhiri pemanggilan `ts_grant_app_role()` sehingga peran terbatas `ts_app` hanya mendapat `EXECUTE` fungsi. Idempoten (`IF NOT EXISTS` / `CREATE OR REPLACE`). |

### 2.2 Diubah (9 berkas)

| Berkas | Perubahan |
| --- | --- |
| `api/db/migrate.js` | Menjalankan `applicant-profiles.sql` setelah `schema.sql` + `backend.sql`; jumlah tabel yang diharapkan 20 → 21. |
| `assets/js/app.js` | Menu "Profil Pelamar" pada `MENUS` penguji & superadmin; route `#/profil-pelamar` dengan `roles: ['superadmin','penguji']`; view `vProfilPelamar()` (grid kartu, pencarian, filter, pagination), popup detail, form tambah/ubah dengan unggah foto + pratinjau sebelum simpan, hapus berkonfirmasi, placeholder foto. |
| `assets/js/app-api.js` | 8 route API baru (`/api/applicants`, `/api/applicants/options`, `/api/applicants/:id`, `POST/PUT/DELETE`, `/api/applicants/:id/photo`, `/api/applicant-blob/:id`) + hydrasi `photo_url` menjadi data-URL melalui `ts_applicant_photo_read` (cache terpisah dari avatar peserta). Role check dispatcher: read `SAEX`, tulis `SA`. |
| `assets/css/style.css` | Blok gaya baru: `.applicant-grid`, `.applicant-card`, `.applicant-photo`/`.apt-photo` (aspect-ratio 2:3, object-fit cover, object-position 20% atas agar wajah tidak terpotong), placeholder "Foto Belum Ada", seksi popup detail, pemilih foto form, responsif. |
| `README.md` | Fitur Penguji/Superadmin + struktur proyek + jumlah tabel (21). |
| `backend/README.md` | Jumlah fungsi (86) + sumber `applicant-profiles.sql`. |
| `docs/TESTING-CHECKLIST.md` | Checklist RBAC Profil Pelamar + hasil uji otomatis & E2E. |
| `docs/DEPLOYMENT.md`, `docs/MULAI-CEPAT-DEPLOY.md` | Penyesuaian jumlah tabel pada petunjuk migrate. |

**Tidak diubah:** `index.html`, `config.js` (URL produksi tetap), `schema.sql`, `backend.sql`, `seed.js`, seluruh fungsi `ts_*` lama, mekanisme login/sesi, dan seluruh halaman fitur eksisting.

---

## 3. Perubahan Database

### 3.1 Tabel baru `applicant_profiles` (tabel ke-21)

| Kelompok | Kolom |
| --- | --- |
| A. Identitas & Biodata | `photo_path`, `full_name` (wajib), `academic_title`, `nik`, `place_of_birth`, `date_of_birth`, `gender` (L/P), `religion`, `marital_status`, `address`, `phone`, `email` |
| B. Pendidikan | `last_education`, `education_institution`, `study_program`, `graduation_year` (1960–2100), `gpa` (0–4) |
| C. Informasi Profesi | `health_worker_type`, `profession`, `position`, `str_number`, `str_expiry`, `work_experience`, `training_history`, `competencies` |
| D. Informasi Pendaftaran | `formation_code`, `formation_name`, `placement_unit`, `registration_number`, `additional_info` |
| Meta | `created_by` (FK users), `created_at`, `updated_at` (trigger) |

Indeks: `lower(full_name)`, `lower(profession)`, `lower(formation_code)`, `lower(placement_unit)`, `nik`. Database yang dipakai **tetap database TES-SKILL yang sama** — tidak ada database baru; tabel/fungsi lain tidak disentuh.

### 3.2 Cara migrasi di produksi

```
cd api
npm install
npm run migrate        # idempoten; aman dijalankan berulang; data lama tidak tersentuh
```

`npm run migrate` menjalankan `schema.sql` → `backend.sql` → `applicant-profiles.sql`, lalu memanggil `ts_grant_app_role()` agar peran `ts_app` mendapat `EXECUTE` untuk fungsi baru. Terverifikasi: fresh install dan re-run pada database berisi data keduanya berhasil, data (5 profil uji, akun, audit, blob) utuh setelah re-run.

### 3.3 Penyimpanan foto

Foto disimpan sebagai bytea di tabel `file_blobs` **yang sudah ada** (pola sama dengan avatar peserta); `photo_path` menyimpan referensi `db:<uuid>`. Unggah/ganti foto membuat blob baru dan menghapus blob lama. Foto bertahan permanen di database dan tetap tampil setelah refresh/logout/login.

---

## 4. Pengaturan Keamanan

1. **Frontend** — menu hanya dirender untuk peran `superadmin`/`penguji`; route `#/profil-pelamar` ditolak untuk peran lain (toast + redirect).
2. **Dispatcher API** — setiap endpoint membawa batas peran: pembacaan `{superadmin, penguji}`, penulisan `{superadmin}`; wajib sesi valid (token cookie `SameSite=Strict; Secure`).
3. **Di dalam database (lapisan utama)** — seluruh fungsi `ts_applicant_*` memanggil `_ts_ctx` (validasi sesi: kedaluwarsa, token_version, akun nonaktif, wajib ganti sandi) lalu `_ts_check_role`. Penguji yang memanggil fungsi tulis mendapat `TS403`; peserta mendapat `TS403` untuk semua endpoint termasuk baca.
4. **Peran DB terbatas `ts_app`** — tanpa hak akses tabel apa pun (terverifikasi `SELECT` ditolak: *permission denied*); hanya `EXECUTE` fungsi `ts_*`. Manipulasi browser tidak dapat melewati batas ini karena otorisasi dieksekusi database.
5. **Privasi** — NIK dan data pribadi hanya muncul pada popup detail yang memerlukan login + peran; kartu pada halaman daftar tidak menyertakan kolom NIK (pencarian NIK tetap bekerja di sisi server). Foto tidak pernah diekspos tanpa sesi: `ts_applicant_photo_read` menolak peserta (TS403) dan sesi tanpa token (TS401).
6. **Anti-injeksi/anti-XSS** — seluruh query berparameter; keluaran HTML di-escape (`esc()`); validasi server untuk NIK (16 digit), e-mail, nomor HP, gender, IPK (0–4), tahun lulus, tanggal.
7. **Audit trail** — `APPLICANT_CREATED`, `APPLICANT_UPDATED` (dengan selisih lama→baru per kolom), `APPLICANT_DELETED`, `APPLICANT_PHOTO_UPDATED` tercatat di `audit_logs`.
8. **Tanpa localStorage** — data aplikasi dan sesi tidak pernah disimpan di localStorage/sessionStorage; berkas foto yang menunggu disimpan hanya di memori runtime (object URL).

Catatan (sudah ada sebelum pengembangan ini, tidak diubah): fungsi `ts_grant_app_role()` ikut diberikan `EXECUTE` kepada `ts_app` oleh desain berkas `backend.sql` asli. Fungsinya idempoten (REVOKE/GRANT ulang) dan tidak membuka eskalasi hak akses baru.

---

## 5. Hasil Pengujian

### 5.1 Uji otomatis tingkat database — 34/34 PASS

Dijalankan sebagai peran `ts_app` (jalur identik dengan produksi) pada PostgreSQL lokal dengan skema penuh platform + migrasi baru.

| # | Skenario (pemetaan daftar uji wajib) | Hasil |
| --- | --- | --- |
| T1 | Superadmin melihat **seluruh** profil pelamar (total=4) | PASS |
| T2a–d | Superadmin menambah, mengedit, menghapus profil; data hilang dari daftar; edit tidak merusak field lain | PASS |
| T3a–e | Unggah foto → tersimpan `db:<uuid>`; terbaca kembali **byte-identik (sha256)**; ganti foto menghapus blob lama; foto tetap ada setelah logout/login baru | PASS |
| T4a–c | Penguji memuat menu (opsi filter) dan melihat kartu **seluruh** pelamar; kartu tidak membocorkan NIK | PASS |
| T5a–b | Penguji membuka popup detail; 29 kolom biodata + foto lengkap sesuai isian Superadmin | PASS |
| T6 | Penguji **tidak dapat** menambah/mengubah/menghapus/mengunggah (semua TS403); data tidak berubah | PASS |
| T7 | Akun Peserta ditolak pada **semua** endpoint termasuk baca foto (TS403) | PASS |
| T8 | Akses langsung API dengan token palsu/tanpa sesi → TS401 | PASS |
| T9 | `ts_app` ditolak akses tabel langsung (permission denied) | PASS |
| T10 | Validasi menolak NIK salah, e-mail salah, HP salah, IPK>4, tanggal lahir masa depan, nama kosong (TS400) | PASS |
| T11a–j | Pencarian nama/NIK/profesi/kode formasi/unit; filter profesi, formasi, unit; filter gabungan; pagination (8 data → hal.1 = 6, hal.2 = 2) | PASS |
| T12 | Audit trail keempat aksi tercatat | PASS |

### 5.2 Uji E2E peramban (Chromium) — lulus seluruh peran

| Peran | Skenario diuji di UI | Hasil |
| --- | --- | --- |
| Superadmin | Menu tampil; 4 kartu + foto asli tampil (placeholder jelas untuk tanpa foto); popup detail penuh; **Tambah** profil dengan unggah foto + **Pratinjau** sebelum simpan; kartu baru muncul dengan foto; **Edit** (jabatan berubah); **Hapus** dengan dialog konfirmasi; pencarian "fulanah" → 1; NIK → 1; filter profesi/formasi/unit; foto tetap tampil **setelah refresh**; halaman Akun & Master Skill tetap normal; tanpa error JavaScript/konsol | PASS |
| Penguji | Menu tampil; kartu seluruh pelamar tampil; popup detail terbuka dengan biodata lengkap; **tanpa** tombol Tambah/Edit/Hapus; catatan "Mode lihat saja (read-only)" | PASS |
| Peserta | Menu **tidak tampil**; URL langsung `#/profil-pelamar` → ditolak + kembali ke dashboard; `GET /api/applicants` → 403 `ACCESS_DENIED`; `GET /api/applicant-blob/:id` → 403 `TS403`; dashboard peserta normal | PASS |

### 5.3 Responsivitas

Desktop 1440px (grid kartu 4–5 kolom), tablet 768×1024 (popup terbaca, sidebar drawer), smartphone 390×844 (filter menumpuk, kartu lebar penuh, popup hampir penuh layar dengan scroll nyaman). Tidak ada teks terpotong; foto tidak pernah distorsi (object-fit cover).

### 5.4 Verifikasi migrasi

- Fresh install (database baru): `npm run migrate` → "Skema 21 tabel … siap", 86 fungsi, `ts_app: ok`.
- Re-run pada database berisi data: berhasil; 5 profil uji, akun, audit, dan blob utuh (tidak ada data terhapus).
- `assets/js/config.js` produksi tidak diubah.

---

## 6. Hal yang Tidak Diubah (sesuai ketentuan)

Fitur seleksi & penilaian uji keterampilan, mekanisme login/autentikasi dan sesi, struktur peran, data peserta yang tersimpan, desain utama platform, serta seluruh halaman eksisting diverifikasi tetap berjalan (dashboard ketiga peran, Biodata Saya, Manajemen Akun, Master Data Skill dibuka kembali pada uji E2E tanpa galat).
