/**
 * Memuat file .env (jika ada) ke process.env tanpa dependensi tambahan.
 * File .env hanya dipakai alat CLI (migrate/seed/superadmin/approle) di komputer
 * lokal; file ini tidak ikut di-push ke Git dan tidak dipakai aplikasi web.
 */
'use strict';
const fs = require('fs');
const path = require('path');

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
    if (!(m[1] in process.env)) process.env[m[1]] = value;
  }
}

module.exports = { loadEnvFile };
