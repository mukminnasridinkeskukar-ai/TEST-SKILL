/* ==========================================================================
   TEST-SKILL - Klien Neon (HTTP driver)
   --------------------------------------------------------------------------
   Memuat driver resmi @neondatabase/serverless (assets/js/vendor/neon-driver.mjs) dan
   menyiapkan jendela jembatan window.TS_DB untuk app-api.js.
   Semua permintaan dikirim lewat HTTPS ke endpoint SQL Neon.

   Mode pengujian: bila window.TS_CONFIG.sqlProxyUrl diisi, permintaan SQL
   diteruskan ke proxy tersebut (dipakai untuk pengembangan/debug lokal).
   ========================================================================== */
import { neon, neonConfig } from './vendor/neon-driver.mjs';

(function () {
  'use strict';
  const cfg = (typeof window !== 'undefined' && window.TS_CONFIG) || {};
  const url = String(cfg.DATABASE_URL || '').trim();
  const proxy = String(cfg.sqlProxyUrl || '').trim();
  const notConfigured = !url || /GANTI/i.test(url);

  let impl = null;
  if (!notConfigured) {
    neonConfig.disableWarningInBrowsers = true; // risiko sudah dimitigasi lewat peran DB terbatas (lihat docs)
    if (proxy) {
      // Mode pengembangan/debug: lewatkan fetch langsung Neon, gunakan proxy.
      const proxyUrl = proxy.replace(/\/+$/, '');
      neonConfig.fetchFunction = async (u, o) => fetch(proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: JSON.parse(o.body).query, params: JSON.parse(o.body).params })
      });
    }
    impl = neon(url);
  }

  function configError() {
    const e = new Error(
      'Aplikasi belum terhubung ke database Neon. ' +
      'Buka berkas assets/js/config.js lalu isi DATABASE_URL dengan koneksi "ts_app" ' +
      'yang dihasilkan oleh perintah "npm run approle" (lihat docs/MULAI-CEPAT-DEPLOY.md).'
    );
    e.status = 0;
    e.code = 'CONFIG_MISSING';
    return e;
  }

  window.TS_DB = {
    ready: notConfigured ? Promise.reject(configError()) : Promise.resolve(),
    configured: !notConfigured,
    async query(text, params) {
      if (notConfigured) throw configError();
      return await impl.query(text, params || []);
    }
  };
})();
