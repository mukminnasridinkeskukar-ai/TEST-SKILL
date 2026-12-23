/**
 * Koneksi PostgreSQL (Neon) + helper query dan transaksi.
 * DATABASE_URL hanya dibaca dari environment variable sisi backend.
 */
'use strict';
const { Pool } = require('pg');

const url = process.env.DATABASE_URL || '';
const PG_URL_RE = /^postgres(ql)?:\/\//i;
if (!url) {
  console.error('[db] DATABASE_URL belum diatur. API tidak dapat mengakses database.');
} else if (!PG_URL_RE.test(url)) {
  // Tolak nilai bukan-PostgreSQL (mis. "file:/..." warisan proyek lain) agar
  // alat CLI tidak diam-diam terhubung ke database yang salah.
  console.error('[db] DATABASE_URL tidak valid: bukan URL PostgreSQL (harus berawalan postgres:// atau postgresql://).');
  console.error('[db] Periksa file api/.env atau variabel lingkungan shell Anda, lalu jalankan ulang.');
  process.exit(1);
}
const isNeon = /neon\.tech/i.test(url);

const pool = new Pool({
  connectionString: url || undefined,
  ssl: isNeon ? { rejectUnauthorized: false } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000
});

/** Query mengembalikan array baris */
async function q(sql, params = []) {
  const res = await pool.query(sql, params);
  return res.rows;
}

/** Query mengembalikan baris pertama atau null */
async function q1(sql, params = []) {
  const res = await pool.query(sql, params);
  return res.rows[0] || null;
}

/**
 * Transaksi database. fn menerima objek { q, q1, client } yang terikat pada
 * satu koneksi. Semua operasi terkait (mis. finalisasi penilaian yang menulis
 * beberapa tabel sekaligus) WAJIB memakai tx agar atomik.
 */
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bound = {
      client,
      q: (sql, params = []) => client.query(sql, params).then(r => r.rows),
      q1: async (sql, params = []) => (await client.query(sql, params)).rows[0] || null
    };
    const out = await fn(bound);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* abaikan */ }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, q, q1, tx };
