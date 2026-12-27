/**
 * TEST-SKILL - Migration runner
 * Menjalankan db/schema.sql + db/backend.sql pada database Neon PostgreSQL
 * yang ditunjuk DATABASE_URL (gunakan DATABASE_URL OWNER dari Neon Console).
 * Aman dijalankan ulang (semua objek memakai IF NOT EXISTS; fungsi backend
 * di-drop lalu dibuat ulang).
 *
 * Cara pakai:
 *   cd api
 *   cp .env.example .env   (isi DATABASE_URL owner dari Neon Console)
 *   npm install
 *   npm run migrate        <- membuat 21 tabel + seluruh fungsi backend
 *   npm run approle        <- membuat peran terbatas ts_app untuk frontend
 *   npm run superadmin -- --username admin
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const { pool, q, q1 } = require('../lib/db');

async function runFile(label, sqlPath) {
  const sql = fs.readFileSync(sqlPath, 'utf8');
  console.log(`[migrate] Menjalankan ${label} ...`);
  await pool.query(sql);
  console.log(`[migrate] ${label} selesai.`);
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[migrate] DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi nilai DATABASE_URL (owner dari Neon Console).');
    process.exit(1);
  }

  await runFile('db/schema.sql (tabel dasar)', path.join(__dirname, 'schema.sql'));
  await runFile('db/backend.sql (fungsi backend ts_*)', path.join(__dirname, 'backend.sql'));
  await runFile('db/applicant-profiles.sql (fitur Profil Pelamar)', path.join(__dirname, 'applicant-profiles.sql'));
  await runFile('db/applicant-import.sql (impor massal CSV Profil Pelamar)', path.join(__dirname, 'applicant-import.sql'));
  await runFile('db/skilltest-applicant-scoring.sql (modul Skill Test Pelamar)', path.join(__dirname, 'skilltest-applicant-scoring.sql'));
  await runFile('db/seed-master-kompetensi.sql (master data skill & kompetensi)', path.join(__dirname, 'seed-master-kompetensi.sql'));

  const row = await q1(
    `SELECT count(*)::int AS c FROM information_schema.tables
     WHERE table_schema='public' AND table_type='BASE TABLE'`
  );
  const expected = 21;
  if (row.c < expected) {
    console.warn(`[migrate] PERINGATAN: jumlah tabel ${row.c} kurang dari yang diharapkan (${expected}). Periksa output error di atas.`);
  } else {
    console.log(`[migrate] Skema ${expected} tabel TEST-SKILL siap (termasuk applicant_profiles).`);
    const funcs = await q1(
      `SELECT count(*)::int AS c FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname='public' AND (p.proname LIKE 'ts\\_%' OR p.proname LIKE '\\_ts\\_%')`
    );
    console.log(`[migrate] Fungsi backend ts_* tersedia: ${funcs.c}.`);
    const roles = await q(`SELECT code, name FROM roles ORDER BY code`);
    if (roles.length) {
      console.log('[migrate] Peran tersedia:', roles.map(r => `${r.code} (${r.name})`).join(', '));
    } else {
      console.log('[migrate] Catatan: tabel peran masih kosong - jalankan "npm run seed" berikutnya.');
    }
    const gr = await q1(`SELECT ts_grant_app_role() AS msg`);
    console.log('[migrate] Hak akses ts_app:', gr.msg);
  }
  await pool.end();
}

main().catch(err => {
  console.error('[migrate] GAGAL:', err.message);
  process.exit(1);
});
