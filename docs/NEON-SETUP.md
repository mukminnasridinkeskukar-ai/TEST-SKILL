# NEON SETUP - Database untuk TEST-SKILL

Platform memakai **Neon PostgreSQL** sebagai database sekaligus backend
(seluruh logika bisnis berupa fungsi PL/pgSQL di `api/db/backend.sql`).

## 1. Membuat Project

1. Masuk [neon.com](https://neon.com) (Free plan cukup untuk operasional dinas skala kecil-menengah).
2. **Create project** -> nama `test-skill` -> region terdekat (mis. `AWS Singapore`).
3. Catat **connection string** OWNER (panel Connect):
   `postgresql://user:password@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
   - gunakan varian **Pooled** untuk aplikasi/CLI (lebih hemat koneksi);
   - string ini = kredensial **owner**: hanya untuk `api/.env` di komputer Anda.

## 2. Menyiapkan Skema, Backend & Peran

```bash
cd api
cp .env.example .env         # isi DATABASE_URL owner
npm install
npm run migrate              # schema.sql (20 tabel) + applicant-profiles.sql (total 21 tabel) + fungsi backend ts_*
npm run seed                 # peran (peserta/penguji/superadmin) + pengaturan sistem
npm run superadmin -- --username admin --email admin@dinkes.kukar.go.id
npm run approle -- --write   # peran TERBATAS ts_app + tulis ke assets/js/config.js
```

Output `npm run migrate` yang benar:

```
[migrate] Menjalankan db/schema.sql (tabel dasar) ...
[migrate] db/backend.sql (fungsi backend ts_*) ... selesai
[migrate] db/schema.sql (tabel dasar) selesai.
[migrate] Skema 21 tabel TEST-SKILL siap (termasuk applicant_profiles).
[migrate] Fungsi backend ts_* tersedia: 92.
[migrate] Hak akses ts_app: ok
```

## 3. Dua Kredensial - Jangan Tertukar

| Kredensial | Dipakai oleh | Disimpan di |
| --- | --- | --- |
| **OWNER** (dari Neon Console) | CLI: `migrate`, `seed`, `superadmin`, `approle` | `api/.env` (lokal saja, tidak ikut Git) |
| **ts_app** (dibuat `npm run approle`) | Frontend di GitHub Pages | `assets/js/config.js` (ikut repo) |

Peran `ts_app` otomatis dibatasi: `REVOKE ALL ON ALL TABLES ... FROM ts_app` +
`GRANT EXECUTE` hanya pada fungsi `ts_*`. Menguji batas hak:

```sql
-- dengan koneksi ts_app:
SELECT * FROM users;          -- ERROR: permission denied for table users
SELECT ts_login('x','y',null,null); -- OK (fungsi backend berjalan)
```

## 4. Tabel Utama (21)

roles, users, participants, participant_profiles, examiners, skills, competencies,
competency_indicators, skill_competencies, examiner_assignments, participant_skills,
exam_schedules, exam_sessions, exam_assessments, assessment_details, exam_results,
audit_logs, system_settings, file_blobs, **app_sessions**, **applicant_profiles**.

- `app_sessions` menyimpan token sesi aplikasi web (masa berlaku 8 jam).
- `file_blobs` menyimpan avatar (BYTEA, dibatasi pengaturan `avatar_max_mb`).
- Soft delete (`deleted_at`) menjaga riwayat ujian tetap utuh.

## 5. Pengaturan Sistem (system_settings)

| Kunci | Default | Arti |
| --- | --- | --- |
| default_passing_standard | 75 | Standar kelulusan bila skill tidak menentukan |
| avatar_max_mb | 2 | Batas ukuran avatar (MB) |
| login_max_attempts | 5 | Percobaan login gagal sebelum terkunci |
| lockout_minutes | 15 | Durasi kunci (menit) |

Diubah dari UI (login Superadmin -> Pengaturan) atau fungsi `ts_settings_update`.

## 6. Ekstensi

`backend.sql` otomatis menjalankan `CREATE EXTENSION IF NOT EXISTS pgcrypto;`
(didukung Neon) untuk hashing bcrypt kata sandi di dalam database.

## 7. Backup & Restore

- **Branching/restore point** Neon: buat branch sebelum perubahan besar; satu klik
  untuk restore.
- **pg_dump** (opsional, dari komputer):
  `pg_dump "$DATABASE_URL" -F c -f backup-testskill.dump`

## 8. Free Plan & Auto-Suspend

Project Neon free plan di-suspend setelah tidak aktif. Permintaan pertama dari
aplikasi akan mengaktifkan kembali (jeda beberapa detik) atau buka console Neon.
Untuk layanan dinas yang aktif harian, ini umumnya tidak terasa.
