/**
 * TEST-SKILL - Utilitas Akun Superadmin
 *
 * Membuat superadmin PERTAMA atau mengatur ulang (reset) kata sandi superadmin
 * yang sudah ada. Berguna bila Anda kehilangan akses ke akun superadmin.
 *
 * Tool ini berjalan langsung di server/database Anda (memerlukan akses DATABASE_URL),
 * sehingga hanya pemilik database yang dapat menjalankannya. Tidak ada kredensial
 * default yang di-hardcode; kata sandi ditampilkan SEKALI di layar lalu wajib
 * diganti saat login pertama.
 *
 * Cara pakai (dari folder api/):
 *   1) Buat superadmin pertama:
 *        npm run superadmin -- --username admin --email admin@dinkes.kukar.go.id
 *      (tanpa --password: sistem membuat kata sandi sementara yang kuat otomatis)
 *
 *   2) Reset kata sandi superadmin yang sudah ada (lupa kata sandi / kunci akses):
 *        npm run superadmin -- --reset admin
 *
 *   Opsi tambahan: --password "KataSandiKuat1!"  --name "Nama Lengkap"
 *
 * Semua aksi tercatat di Audit Log (SUPERADMIN_CREATED / SUPERADMIN_PASSWORD_RESET).
 */
'use strict';
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const bcrypt = require('bcryptjs');
const { pool, q, q1 } = require('../lib/db');
const { validatePassword } = require('../lib/security');

/* --------------------------- Parsing argumen CLI --------------------------- */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--reset') {
      // Mendukung dua bentuk: `--reset admin` atau `--reset` disertai `--username admin`
      out.reset = (argv[i + 1] && !String(argv[i + 1]).startsWith('--')) ? argv[++i] : true;
    }
    else if (a === '--username' && argv[i + 1]) out.username = argv[++i];
    else if (a === '--email' && argv[i + 1]) out.email = argv[++i];
    else if (a === '--name' && argv[i + 1]) out.name = argv[++i];
    else if (a === '--password' && argv[i + 1]) out.password = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function printHelp() {
  console.log(`
TEST-SKILL - Utilitas Akun Superadmin

Membuat superadmin pertama:
  npm run superadmin -- --username admin --email admin@dinkes.kukar.go.id

Reset kata sandi superadmin yang sudah ada (lupa kata sandi):
  npm run superadmin -- --reset admin

Opsi:
  --username <nama>   Username (4-40 karakter: huruf kecil, angka, titik, underscore, strip)
  --email <email>     Email superadmin (opsional)
  --name <nama>       Nama lengkap (opsional, default "Superadmin")
  --password <teks>   Kata sandi manual (opsional; bila kosong dibuat otomatis & kuat)
  --reset <username>  Mode reset kata sandi akun superadmin yang sudah ada
`);
}

/** Kata sandi sementara acak yang selalu memenuhi kebijakan (mirip security.js) */
function genTempPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digit = '23456789';
  const symbol = '!@#$%&*?';
  const all = upper + lower + digit + symbol;
  const pick = set => set[Math.floor(Math.random() * set.length)];
  const chars = [pick(upper), pick(lower), pick(digit), pick(symbol)];
  for (let i = 0; i < 8; i++) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Pastikan 3 peran dasar tersedia agar tool bisa dijalankan tanpa seed */
async function ensureRoles() {
  const ROLES = [
    { code: 'peserta', name: 'Peserta', description: 'SDM Kesehatan yang mengikuti uji keterampilan' },
    { code: 'penguji', name: 'Penguji', description: 'Penilai yang melaksanakan uji keterampilan' },
    { code: 'superadmin', name: 'Superadmin', description: 'Pengelola sistem, master data, laporan, dan audit' }
  ];
  for (const r of ROLES) {
    await q(
      `INSERT INTO roles (code, name, description) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO NOTHING`,
      [r.code, r.name, r.description]
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!process.env.DATABASE_URL) {
    console.error('[superadmin] DATABASE_URL belum diatur.');
    console.error('[superadmin] Isi DATABASE_URL pada file api/.env (salin dari .env.example) atau environment variable.');
    process.exit(1);
  }

  if (args.help || (!args.username && !args.reset)) {
    printHelp();
    await pool.end();
    return;
  }

  await ensureRoles();
  const roleId = (await q1(`SELECT id FROM roles WHERE code = 'superadmin'`)).id;

  const printOnce = (username, tempPassword, isReset) => {
    console.log('');
    console.log('==================================================================');
    console.log(`  ${isReset ? 'KATA SANDI BARU' : 'AKUN SUPERADMIN BERHASIL DIBUAT'}`);
    console.log('==================================================================');
    console.log(`  URL login   : halaman login aplikasi TEST-SKILL Anda`);
    console.log(`  Username    : ${username}`);
    console.log(`  Kata sandi  : ${tempPassword}`);
    console.log('------------------------------------------------------------------');
    console.log('  PENTING:');
    console.log('  - Kata sandi di atas HANYA tampil sekali di layar ini.');
    console.log('  - Saat login pertama, sistem MENWAJIBKAN mengganti kata sandi.');
    console.log('  - Simpan sekarang di tempat aman sebelum menutup terminal.');
    console.log('==================================================================');
    console.log('');
  };

  const validateUsername = (u) => {
    if (!/^[a-z0-9._-]{4,40}$/.test(u)) {
      console.error('[superadmin] Username hanya boleh 4-40 karakter: huruf kecil, angka, titik, underscore, strip.');
      process.exit(1);
    }
  };

  const resolvePassword = () => {
    if (args.password) {
      const err = validatePassword(args.password);
      if (err) {
        console.error('[superadmin] Kata sandi tidak memenuhi syarat: ' + err);
        process.exit(1);
      }
      return { pw: args.password, generated: false };
    }
    return { pw: genTempPassword(), generated: true };
  };

  try {
    /* ------------------------- MODE RESET ------------------------- */
    if (args.reset) {
      const uname = String(typeof args.reset === 'string' ? args.reset : args.username || '').trim().toLowerCase();
      if (!uname) {
        console.error('[superadmin] Sebutkan username yang akan di-reset: npm run superadmin -- --reset <username>');
        process.exit(1);
      }
      validateUsername(uname);
      const user = await q1(
        `SELECT u.id, u.username, u.full_name, u.is_active FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE lower(u.username) = $1 AND r.code = 'superadmin' AND u.deleted_at IS NULL`,
        [uname]
      );
      if (!user) {
        const existing = await q(
          `SELECT u.username FROM users u JOIN roles r ON r.id = u.role_id
           WHERE r.code = 'superadmin' AND u.deleted_at IS NULL ORDER BY u.username`
        );
        console.error(`[superadmin] Akun superadmin "${uname}" tidak ditemukan.`);
        if (existing.length) {
          console.error('[superadmin] Superadmin yang terdaftar: ' + existing.map(r => r.username).join(', '));
        } else {
          console.error('[superadmin] Belum ada superadmin sama sekali. Gunakan mode buat (tanpa --reset).');
        }
        process.exit(1);
      }

      const { pw, generated } = resolvePassword();
      const hash = await bcrypt.hash(pw, 10);
      await q(
        `UPDATE users SET password_hash = $2, must_change_password = true,
                         token_version = token_version + 1
         WHERE id = $1`,
        [user.id, hash]
      );
      await q(
        `INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id, description, new_values)
         VALUES ($1, 'superadmin', 'SUPERADMIN_PASSWORD_RESET', 'user', $2,
                 'Kata sandi superadmin diatur ulang melalui utilitas create-superadmin (akses langsung database).',
                 jsonb_build_object('username', $3::text))`,
        [user.id, user.id, user.username]
      );
      console.log(`[superadmin] Kata sandi akun "${user.username}" berhasil diatur ulang.`);
      console.log('[superadmin] Semua sesi login lama akun ini telah ditangguhkan otomatis.');
      printOnce(user.username, pw, true);
      await pool.end();
      console.log('[superadmin] Selesai.');
      return;
    }

    /* ------------------------- MODE BUAT -------------------------- */
    const uname = String(args.username).trim().toLowerCase();
    validateUsername(uname);
    const email = args.email ? String(args.email).trim() : null;
    const fullName = args.name ? String(args.name).trim() : 'Superadmin';

    const existingSuperadmins = await q(
      `SELECT u.username FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.code = 'superadmin' AND u.deleted_at IS NULL ORDER BY u.username`
    );
    if (existingSuperadmins.length > 0) {
      console.error('[superadmin] Sudah ada superadmin terdaftar: ' + existingSuperadmins.map(r => r.username).join(', '));
      console.error('[superadmin] Untuk mengatur ulang kata sandi salah satunya, jalankan:');
      console.error('[superadmin]   npm run superadmin -- --reset <username>');
      process.exit(1);
    }

    const duplicate = await q1(`SELECT id FROM users WHERE lower(username) = $1`, [uname]);
    if (duplicate) {
      console.error(`[superadmin] Username "${uname}" sudah dipakai pengguna lain. Pilih username berbeda.`);
      process.exit(1);
    }

    const { pw, generated } = resolvePassword();
    const hash = await bcrypt.hash(pw, 10);
    const user = await q1(
      `INSERT INTO users (role_id, username, password_hash, full_name, email, must_change_password)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING id, username`,
      [roleId, uname, hash, fullName, email]
    );
    await q(
      `INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id, description, new_values)
       VALUES ($1, 'superadmin', 'SUPERADMIN_CREATED', 'user', $2,
               'Superadmin dibuat melalui utilitas create-superadmin (akses langsung database).',
               jsonb_build_object('username', $3::text))`,
      [user.id, user.id, user.username]
    );
    console.log(`[superadmin] Akun superadmin "${user.username}" berhasil dibuat.`);
    if (!generated) console.log('[superadmin] Kata sandi diatur sesuai nilai --password Anda.');
    printOnce(user.username, pw, false);
    await pool.end();
    console.log('[superadmin] Selesai.');
  } catch (err) {
    console.error('[superadmin] GAGAL:', err.message);
    process.exit(1);
  }
}

main();
