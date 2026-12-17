/**
 * TEST-SKILL - Membuat peran database TERBATAS "ts_app" untuk frontend
 * ============================================================================
 * Arsitektur GitHub Pages + Neon tidak memiliki server backend, sehingga
 * peramban terhubung langsung ke Neon. Agar tetap aman, frontend TIDAK
 * menggunakan kredensial owner, melainkan peran khusus "ts_app" yang:
 *   - TIDAK memiliki hak akses langsung ke tabel apa pun;
 *   - hanya boleh EXECUTE fungsi backend ts_* (api/db/backend.sql);
 *   - seluruh pemeriksaan peran/sesi/audit dilakukan DI DALAM fungsi.
 *
 * Cara pakai (dari folder api/, dengan DATABASE_URL OWNER di .env):
 *   npm run approle
 *     -> membuat peran (atau mengganti kata sandinya bila sudah ada) lalu
 *        mencetak DATABASE_URL "ts_app" untuk ditempel ke assets/js/config.js.
 *
 * Opsi:
 *   --write    juga menulis nilai ke ../assets/js/config.js secara otomatis
 *   --show     hanya menampilkan kredensial ts_app saat ini (tanpa mengubah)
 *
 * Kredensial ts_app TIDAK dihardcode; kata sandi dibuat acak (48 karakter).
 * ============================================================================
 */
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const { pool, q, q1 } = require('../lib/db');

function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    if (a === '--write') out.write = true;
    else if (a === '--show') out.show = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function genPassword() {
  // 48 karakter alfanumerik base64url (aman langsung disisipkan ke DDL
  // tanpa karakter kutip; penggantian kutip tetap dilakukan sebagai bantalan).
  return crypto.randomBytes(36).toString('base64url').replace(/'/g, '');
}

/** Literal string SQL yang di-escape (untuk DDL tanpa parameter terikat) */
function sqlStr(v) {
  return "'" + String(v).replace(/'/g, "''") + "'";
}

function printHelp() {
  console.log(`
TEST-SKILL - Peran database terbatas "ts_app" untuk frontend

Membuat/mengganti kredensial frontend:
  npm run approle
  npm run approle -- --write   (sekalian menulis ke ../assets/js/config.js)

Menampilkan kredensial ts_app saat ini:
  npm run approle -- --show
`);
}

/** Ambil host/port/dbname dari DATABASE_URL owner untuk menyusun URL ts_app */
function deriveBase(url) {
  const m = url.match(/^postgres(?:ql)?:\/\/[^@]+@([^/?#]+)(?:\/([^?#]*))?/i);
  if (!m) throw new Error('DATABASE_URL tidak dapat dibaca.');
  const hostPort = m[1];
  let dbname = m[2] ? decodeURIComponent(m[2].split('?')[0]) : 'neondb';
  return { hostPort, dbname };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { printHelp(); process.exit(0); }
  const adminUrl = process.env.DATABASE_URL || '';
  if (!adminUrl) {
    console.error('[approle] DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi nilai DATABASE_URL (owner).');
    process.exit(1);
  }
  if (args.show) {
    const row = await q1(`SELECT rolname FROM pg_roles WHERE rolname = 'ts_app'`);
    if (!row) { console.log('[approle] Peran "ts_app" belum dibuat. Jalankan: npm run approle'); process.exit(0); }
    console.log('[approle] Peran "ts_app" sudah ada. Kata sandi tidak dapat ditampilkan kembali.');
    console.log('[approle] Untuk kredensial baru, jalankan: npm run approle (kata sandi lama otomatis diganti).');
    await pool.end();
    return;
  }

  const password = genPassword();
  const existing = await q1(`SELECT 1 AS ok FROM pg_roles WHERE rolname = 'ts_app'`);

  if (existing) {
    console.log('[approle] Peran "ts_app" sudah ada - mengganti kata sandi & memastikan hak akses terbatas.');
    // ALTER ROLE adalah utility statement: tidak menerima parameter terikat ($1),
    // sehingga kata sandi disisipkan sebagai literal yang sudah di-escape.
    await q(`ALTER ROLE ts_app WITH LOGIN PASSWORD ${sqlStr(password)}`);
  } else {
    console.log('[approle] Membuat peran database terbatas "ts_app" ...');
    await q(`CREATE ROLE ts_app LOGIN PASSWORD ${sqlStr(password)}`);
  }
  await q(`ALTER ROLE ts_app WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`);
  await q(`GRANT USAGE ON SCHEMA public TO ts_app`);

  // Jalankan penguncian hak akses (REVOKE tabel + GRANT EXECUTE fungsi ts_*)
  const res = await q1(`SELECT ts_grant_app_role() AS msg`);
  console.log('[approle] ts_grant_app_role() =>', res.msg);

  const { hostPort, dbname } = deriveBase(adminUrl);
  const appUrl = `postgresql://ts_app:${encodeURIComponent(password)}@${hostPort}/${dbname}?sslmode=require`;

  console.log('\n==================================================================');
  console.log('  DATABASE_URL UNTUK FRONTEND (peran terbatas ts_app)');
  console.log('  Tempel nilai berikut ke assets/js/config.js pada bagian DATABASE_URL:');
  console.log('------------------------------------------------------------------');
  console.log(appUrl);
  console.log('==================================================================');
  console.log('  Kata sandi ts_app baru hanya tampil di layar ini.');
  console.log('  Jalankan ulang "npm run approle" kapan pun untuk menggantinya.');
  console.log('==================================================================');

  if (args.write) {
    const cfgPath = path.join(__dirname, '..', '..', 'assets', 'js', 'config.js');
    if (fs.existsSync(cfgPath)) {
      let src = fs.readFileSync(cfgPath, 'utf8');
      const re = /(DATABASE_URL:\s*')(.*?)(')/;
      if (re.test(src)) {
        src = src.replace(re, '$1' + appUrl.replace(/\$/g, '$$$$') + '$3');
        fs.writeFileSync(cfgPath, src, 'utf8');
        console.log('[approle] Berhasil ditulis otomatis ke assets/js/config.js. Jangan lupa commit & push.');
      } else {
        console.warn('[approle] Pola DATABASE_URL tidak ditemukan di assets/js/config.js - salin manual dari atas.');
      }
    } else {
      console.warn('[approle] assets/js/config.js tidak ditemukan - salin manual dari atas.');
    }
  } else {
    console.log('[approle] Tips: jalankan "npm run approle -- --write" untuk menulis otomatis ke assets/js/config.js.');
  }

  await pool.end();
}

main().catch(err => {
  console.error('[approle] GAGAL:', err.message);
  process.exit(1);
});
