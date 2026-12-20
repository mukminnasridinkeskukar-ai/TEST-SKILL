# DEPLOYMENT - GitHub Pages + Neon PostgreSQL

Dokumen arsitektur & operasional. Panduan langkah demi langkah ada di
[MULAI-CEPAT-DEPLOY.md](MULAI-CEPAT-DEPLOY.md).

## 1. Arsitektur

```
+-----------------------------+        HTTPS (fetch, /sql)      +---------------------------+
|  GitHub Pages (statis)      | -------------------------------> |  Neon PostgreSQL          |
|  index.html, assets/js/app.js,     |   @neondatabase/serverless      |  - 21 tabel (schema.sql + applicant-profiles.sql)  |
|  assets/js/neon-client.mjs,        |   peran DB TERBATAS ts_app      |  - fungsi backend ts_*    |
|  assets/js/app-api.js, assets/js/config.js|                                 |    (backend.sql)          |
+-----------------------------+                                 +---------------------------+
        ^                                                                  ^
        | npm run migrate / seed / superadmin / approle                    |
        +------------------ alat CLI di komputer Anda (DATABASE_URL OWNER)-+
```

- **Hosting**: GitHub Pages menyajikan berkas statis (root repositori, `.nojekyll`).
- **Backend**: Neon menjalankan logika bisnis sebagai fungsi PL/pgSQL
  (`api/db/backend.sql`) - satu pemanggilan fungsi = satu transaksi atomik.
- **Klien**: driver resmi `@neondatabase/serverless` (v1.2.2, dibundel di
  `assets/js/vendor/neon-driver.mjs`) mengirim setiap pemanggilan fungsi sebagai 1 permintaan
  HTTPS ke endpoint SQL Neon.
- **Sesi**: token disimpan di tabel `app_sessions` (klien memegang token di
  `sessionStorage`, 8 jam); `token_version` menonaktifkan sesi lama setelah
  perubahan/reset kata sandi.

## 2. Alur Penyebaran (Ringkas)

| Tahap | Perintah/aksi | Kredensial yang dipakai |
| --- | --- | --- |
| 1. Buat DB | Neon Console -> Create project | akun Neon |
| 2. Skema + backend | `cd api && npm run migrate` | owner (`api/.env`) |
| 3. Data dasar | `npm run seed` | owner |
| 4. Superadmin pertama | `npm run superadmin -- --username admin` | owner |
| 5. Peran frontend | `npm run approle -- --write` | owner |
| 6. Publikasi | `git push` + aktifkan GitHub Pages (branch `main`, root) | akun GitHub |

## 3. Model Keamanan

1. **Peran terbatas `ts_app`** - frontend hanya memegang kredensial peran ini:
   - `REVOKE ALL ON ALL TABLES/SEQUENCES ... FROM ts_app` (tidak bisa SELECT/INSERT/DELETE tabel);
   - `GRANT EXECUTE` hanya pada fungsi `ts_*` / `_ts_*`;
   - semua fungsi `SECURITY DEFINER` dengan `SET search_path = public, pg_temp`.
2. **Pemeriksaan di dalam database** (tidak dapat dilewati klien):
   - sesi + masa berlaku + `token_version` + akun nonaktif (`_ts_ctx`);
   - RBAC per fungsi (`_ts_check_role`) - peserta/penguji/superadmin;
   - kepemilikan data (peserta hanya datanya, penguji hanya peserta yang ditugaskan);
   - kebijakan kata sandi, batas percobaan login (audit `LOGIN_FAILED`),
   - validasi seluruh input (NIK 16 digit, tanggal, bobot 0-100, dsb.).
3. **Kata sandi** bcrypt (`pgcrypto crypt/gen_salt`, faktor 10); audit tidak pernah
   mencatat kata sandi.
4. **Audit trail** ditulis di dalam transaksi fungsi - atomik dengan perubahan data.

### Risiko yang diketahui dan mitigasinya

| Risiko | Penjelasan | Mitigasi |
| --- | --- | --- |
| `DATABASE_URL ts_app` terlihat publik | Ada di `assets/js/config.js` sisi klien. | Peran tanpa akses tabel; hanya fungsi berpagu peran. Ganti kredensial kapan saja: `npm run approle -- --write`. |
| Penyerang mencoba brute-force login lewat fungsi | Fungsi `ts_login` publik. | Batas percobaan (default 5x/15 menit per username) + kata sandi kuat + wajib ganti sandi pertama. |
| Jaringan melihat kueri | Semua lewat HTTPS/TLS Neon (`sslmode=require`). | Standar transport terenkripsi. |
| Kueri ad-hoc penyerang dengan kredensial ts_app | Bisa memanggil fungsi apa pun. | Fungsi selalu memvalidasi sesi/token & peran; data sensitif hanya dikirim ke sesi berhak. |

### Perbedaan perilaku vs versi server Node (sebelumnya)

- Cookie `HttpOnly` diganti **token sesi di `sessionStorage`** (8 jam; hilang saat
  tab ditutup - login ulang diperlukan).
- Ekspor CSV/XLSX dibangun di peramban (data sama; XLSX tanpa gaya sel berwarna).
- `IP address` pada audit log diisi `null` (peramban tidak memiliki alamat IP
  server); `user_agent` tetap tercatat.

## 4. Pemeliharaan

- **Migrasi ulang** setelah mengubah `schema.sql`/`backend.sql`:
  `cd api && npm run migrate` (idempoten; fungsi backend di-drop & dibuat ulang).
- **Rotasi kredensial ts_app**: `npm run approle -- --write` lalu commit `assets/js/config.js`.
- **Backup**: gunakan fitur Neon (branch/restore point) atau `pg_dump` dengan
  DATABASE_URL owner.
- **Peran berpindah hosting?** Tidak diperlukan konfigurasi tambahan; cukup push.

## 5. Struktur Deployment Files

```
.nojekyll                 WAJIB ada agar GitHub Pages menyajikan js/ (tanpa Jekyll)
index.html                memuat assets/js/config.js -> assets/js/vendor/xlsx.min.js -> assets/js/neon-client.mjs
                          -> assets/js/app-api.js -> assets/js/app.js (urutan penting)
assets/js/config.js              satu-satunya berkas yang diubah saat deploy (DATABASE_URL ts_app)
api/.env                  TIDAK ikut di-push (.gitignore); hanya untuk CLI lokal
```
