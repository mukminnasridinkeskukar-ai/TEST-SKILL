# backend/ — Arsitektur Backend TEST-SKILL

Backend aplikasi ini **berjalan sepenuhnya di dalam Neon PostgreSQL**, bukan
sebagai proses Node terpisah. Hal ini disengaja: hosting aplikasi adalah
**GitHub Pages (statis)**, sehingga tidak ada proses server yang bisa dijalankan
di hosting. Backend "server-side" diwujudkan sebagai **fungsi PL/pgSQL** yang
dieksekusi di server database Neon.

## Komponen backend

| Komponen | Lokasi | Peran |
|---|---|---|
| Skema database (21 tabel) | `api/db/schema.sql` + `api/db/applicant-profiles.sql` | Tabel, relasi, foreign key, index, constraint |
| Logika backend (86 fungsi) | `api/db/backend.sql` + `api/db/applicant-profiles.sql` | Autentikasi, sesi, RBAC, CRUD seluruh modul, profil pelamar, audit, laporan |
| Peran frontend terbatas | fungsi `ts_grant_app_role()` | Role DB `ts_app`: TANPA hak akses tabel, hanya `EXECUTE` fungsi `ts_*` |
| Alat CLI (owner saja) | `api/db/*.js` + `api/lib/{db,env,security}.js` | `npm run migrate / seed / superadmin / activate / approle` |

## Keamanan (mengapa frontend "menyentuh" Neon secara aman)

1. Frontend tidak pernah memakai kredensial owner. `assets/js/config.js` hanya
   berisi URL peran **`ts_app`** — peran database tanpa hak baca/tulis tabel
   (terverifikasi: `SELECT * FROM users` sebagai `ts_app` → *permission denied*).
2. Semua operasi data melewati fungsi `ts_*` yang **memvalidasi sesi, role, dan
   mencatat audit di dalam database** (`_ts_ctx`, `_ts_check_role`, `_ts_audit`).
3. Sesi pengguna disimpan server-side pada tabel `app_sessions` (kedaluwarsa +
   `token_version`); peramban hanya membawa token UUID buram melalui cookie
   `Secure; SameSite=Strict`. **localStorage/sessionStorage tidak dipakai.**
4. Password pengguna di-hash (bcrypt/pgcrypto `$2a$`) dan diverifikasi **di dalam
   database**; tidak ada plaintext maupun secret di frontend.

## Batas yang harus dijaga

- Jangan menempelkan `DATABASE_URL` owner ke file mana pun di frontend.
- Jangan menambah hak akses langsung ke tabel untuk `ts_app`.
- Perubahan logika backend dilakukan di `api/db/backend.sql`, lalu
  `npm run migrate` (idempotent, aman diulang, tidak menghapus data).
- Kredensial owner hanya untuk alat CLI melalui `api/.env` (tidak ikut di-push).
