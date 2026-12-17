/**
 * TEST-SKILL - Aktivasi penuh akun Superadmin
 * ============================================================================
 * Menonaktifkan penanda "wajib ganti kata sandi" dan memastikan akun aktif,
 * sehingga kredensial awal superadmin DAPAT LANGSUNG dipakai untuk login dan
 * mengakses seluruh fitur (tanpa verifikasi email, tanpa persetujuan lain).
 * Aksi tercatat di Audit Log (SUPERADMIN_ACTIVATED).
 *
 * Cara pakai (dari folder api/, dengan DATABASE_URL OWNER di .env/env):
 *   npm run activate -- superadmin
 * ============================================================================
 */
'use strict';
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const { pool, q, q1 } = require('../lib/db');

async function main() {
  const username = (process.argv[2] || '').trim().toLowerCase();
  if (!process.env.DATABASE_URL) {
    console.error('[activate] DATABASE_URL belum diatur (isi api/.env atau environment variable).');
    process.exit(1);
  }
  if (!username) {
    console.error('Pakai: npm run activate -- <username superadmin>');
    process.exit(1);
  }

  const user = await q1(
    `SELECT u.id, u.username, r.code AS role
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE lower(u.username) = $1 AND u.deleted_at IS NULL`,
    [username]
  );
  if (!user) {
    console.error(`[activate] Akun "${username}" tidak ditemukan (atau bukan akun aktif).`);
    process.exit(1);
  }
  if (user.role !== 'superadmin') {
    console.error(`[activate] Akun "${username}" berperan "${user.role}" - bukan superadmin.`);
    process.exit(1);
  }

  await q(
    `UPDATE users SET must_change_password = false, is_active = true WHERE id = $1`,
    [user.id]
  );
  await q(
    `INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id, description, new_values)
     VALUES ($1, 'superadmin', 'SUPERADMIN_ACTIVATED', 'user', $2,
             'Superadmin diaktifkan penuh (tanpa wajib ganti sandi) melalui utilitas activate-superadmin.',
             jsonb_build_object('username', $3::text))`,
    [user.id, String(user.id), user.username]
  );

  console.log(`[activate] Akun "${user.username}" AKTIF PENUH:`);
  console.log('[activate] - must_change_password = false (kredensial awal langsung dipakai)');
  console.log('[activate] - is_active = true');
  console.log('[activate] - akses seluruh menu/modul terbuka (role superadmin)');
  await pool.end();
}

main().catch(err => {
  console.error('[activate] GAGAL:', err.message);
  process.exit(1);
});
