/* ==========================================================================
   TEST-SKILL - Konfigurasi Aplikasi (SATU-SATUNYA berkas yang perlu diedit)
   --------------------------------------------------------------------------
   Platform: GitHub Pages (hosting) + Neon PostgreSQL (database sekaligus
   backend). Tidak memerlukan server Node, Vercel, ataupun Netlify.

   CARA MENGISI:
   1) Jalankan di komputer Anda (sekali, dari folder api/):
        npm install
        npm run migrate      (pakai DATABASE_URL owner dari Neon Console)
        npm run superadmin -- --username admin
        npm run approle      (membuat peran TERBATAS "ts_app" untuk frontend)
   2) Salin nilai "DATABASE_URL ts_app" yang dicetak oleh npm run approle
      ke kolom DATABASE_URL di bawah ini, lalu commit & push ke GitHub.

   PENTING - KEAMANAN:
   - Nilai ini berada di sisi klien (frontend), sehingga SETIAP pengunjung
     situs dapat melihatnya. Itulah sebabnya npm run approle membuat peran
     khusus "ts_app" yang:
       * TIDAK memiliki hak akses langsung ke tabel apa pun;
       * hanya boleh MEMANGGIL fungsi backend (backend.sql) yang seluruh
         pemeriksaan peran, sesi, dan auditnya dilakukan DI DALAM database.
   - JANGAN PERNAH menempel DATABASE_URL owner/admin dari Neon Console di
     sini. Kredensial owner hanya untuk alat CLI (migrate/seed/superadmin)
     yang dijalankan di komputer Anda.
   ========================================================================== */

window.TS_CONFIG = {
  /* WAJIB - koneksi "ts_app" dari `npm run approle`.
     Contoh bentuk:
       postgresql://ts_app:KATA-SANDI@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require */
  DATABASE_URL: 'postgresql://ts_app:VHsflK4TFLoBJI_oMZ4XJgQGEKlLFG3lT6i3zsE74sRLKA4L@ep-wispy-rice-bi6d0iza-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',

  /* OPSIONAL - hanya untuk pengembangan/debug lokal: URL proxy /sql
     (mis. alat pengujian). Kosongkan untuk produksi (langsung ke Neon). */
  sqlProxyUrl: ''
};
