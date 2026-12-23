/**
 * Memuat file .env (jika ada) ke process.env tanpa dependensi tambahan.
 * File .env hanya dipakai alat CLI (migrate/seed/superadmin/approle) di komputer
 * lokal; file ini tidak ikut di-push ke Git dan tidak dipakai aplikasi web.
 *
 * Aturan presedensi (penting untuk keamanan instalasi): nilai DATABASE_URL pada
 * file .env MENANG atas nilai yang diwarisi shell BILA nilai warisan bukan URL
 * PostgreSQL. Ini mencegah kegagalan siluman: komputer yang masih menyimpan
 * DATABASE_URL lama milik proyek lain (mis. "file:/..." atau URL postgres
 * database LAIN) membuat alat CLI terhubung - diam-diam - ke database yang
 * salah (migrasi/seed jalan di tempat yang tidak disangka). Nilai warisan yang
 * SAH (berawalan postgres:// atau postgresql://) tetap dihormati (prinsip
 * 12-factor) sehingga pengguna yang sengaja mengekspor variabel ini di shell
 * tidak terpengaruh.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const PG_URL_RE = /^postgres(ql)?:\/\//i;

function loadEnvFile(dir) {
  const envPath = path.join(dir, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    const inherited = process.env[m[1]];
    const override = !(m[1] in process.env) ||
      (m[1] === 'DATABASE_URL' && !PG_URL_RE.test(String(inherited || '')));
    if (override) process.env[m[1]] = value;
  }
}

module.exports = { loadEnvFile };
