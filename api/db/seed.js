/**
 * TEST-SKILL - Seed / Bootstrap
 *
 * Menyiapkan data dasar: 3 peran (roles), pengaturan sistem default, dan
 * superadmin PERTAMA yang kredensialnya diambil dari environment variables.
 * Tidak ada kredensial default yang di-hardcode di source code.
 *
 * Cara pakai:
 *   cd api
 *   cp .env.example .env  (isi DATABASE_URL + BOOTSTRAP_SUPERADMIN_*)
 *   npm run seed
 *
 * Setelah seed sukses: HAPUS nilai BOOTSTRAP_SUPERADMIN_PASSWORD dari .env.
 * Superadmin wajib mengganti kata sandi saat login pertama (forced).
 */
'use strict';
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const bcrypt = require('bcryptjs');
const { pool, q, q1 } = require('../lib/db');
const { validatePassword } = require('../lib/security');

const ROLES = [
  { code: 'peserta', name: 'Peserta', description: 'SDM Kesehatan yang mengikuti uji keterampilan' },
  { code: 'penguji', name: 'Penguji', description: 'Penilai yang melaksanakan uji keterampilan' },
  { code: 'superadmin', name: 'Superadmin', description: 'Pengelola sistem, master data, laporan, dan audit' }
];

const SETTINGS = [
  { key: 'default_passing_standard', value: 75, description: 'Standar kelulusan default (skor 0-100) bila skill tidak menentukan sendiri' },
  { key: 'avatar_max_mb', value: 2, description: 'Ukuran maksimal file avatar dalam MB' },
  { key: 'login_max_attempts', value: 5, description: 'Jumlah maksimal percobaan login gagal sebelum akun/username dikunci sementara' },
  { key: 'lockout_minutes', value: 15, description: 'Durasi penguncian setelah melewati batas percobaan login (menit)' }
];

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[seed] DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi nilai DATABASE_URL.');
    process.exit(1);
  }

  // 1) Peran
  for (const r of ROLES) {
    await q(
      `INSERT INTO roles (code, name, description) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
      [r.code, r.name, r.description]
    );
  }
  console.log('[seed] 3 peran siap: peserta, penguji, superadmin.');

  // 2) Pengaturan default
  for (const s of SETTINGS) {
    await q(
      `INSERT INTO system_settings (key, value, description) VALUES ($1, to_jsonb($2::int), $3)
       ON CONFLICT (key) DO NOTHING`,
      [s.key, s.value, s.description]
    );
  }
  console.log('[seed] Pengaturan sistem default siap.');

  // 3) Bootstrap superadmin pertama
  const username = (process.env.BOOTSTRAP_SUPERADMIN_USERNAME || '').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_SUPERADMIN_PASSWORD || '';
  const email = (process.env.BOOTSTRAP_SUPERADMIN_EMAIL || '').trim() || null;

  if (!username || !password) {
    console.warn('[seed] BOOTSTRAP_SUPERADMIN_USERNAME / BOOTSTRAP_SUPERADMIN_PASSWORD tidak diisi.');
    console.warn('[seed] Bootstrap superadmin DILEWATI. Isi kedua variabel tersebut lalu jalankan ulang "npm run seed".');
    await pool.end();
    return;
  }
  if (!/^[a-z0-9._-]{4,40}$/.test(username)) {
    console.error('[seed] Username superadmin hanya boleh 4-40 karakter: huruf kecil, angka, titik, underscore, atau strip.');
    process.exit(1);
  }
  const pwError = validatePassword(password);
  if (pwError) {
    console.error('[seed] Password superadmin tidak memenuhi syarat: ' + pwError);
    process.exit(1);
  }

  const existing = await q1(`SELECT id FROM users WHERE lower(username) = $1 AND deleted_at IS NULL`, [username]);
  if (existing) {
    console.log(`[seed] Superadmin "${username}" sudah ada. Bootstrap dilewati (idempotent).`);
  } else {
    const roleId = (await q1(`SELECT id FROM roles WHERE code = 'superadmin'`)).id;
    const hash = await bcrypt.hash(password, 10);
    const user = await q1(
      `INSERT INTO users (role_id, username, password_hash, full_name, email, must_change_password)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING id, username`,
      [roleId, username, hash, 'Superadmin', email]
    );
    await q(
      `INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id, description, new_values)
       VALUES ($1, 'superadmin', 'BOOTSTRAP', 'user', $2, 'Bootstrap superadmin pertama dibuat.', jsonb_build_object('username', $2))`,
      [user.id, user.username]
    );
    console.log(`[seed] Superadmin "${username}" BERHASIL dibuat (wajib ganti kata sandi saat login pertama).`);
    console.log('[seed] PENTING: hapus BOOTSTRAP_SUPERADMIN_PASSWORD dari file .env sekarang.');
  }

  await pool.end();
  console.log('[seed] Selesai.');
}

main().catch(err => {
  console.error('[seed] GAGAL:', err.message);
  process.exit(1);
});
