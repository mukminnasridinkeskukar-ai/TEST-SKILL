# MULAI CEPAT DEPLOY - GitHub Pages + Neon (Tanpa Vercel / Netlify)

Platform ini **hanya** memakai:

- **GitHub** = repositori + hosting frontend (GitHub Pages)
- **Neon** = database PostgreSQL sekaligus **backend** (fungsi PL/pgSQL)

Tidak perlu akun Vercel/Netlify/server apa pun. Ikuti 5 langkah berikut dari awal
sampai aplikasi terbuka di GitHub Pages.

---

## Langkah 1 - Buat Database di Neon

1. Daftar/masuk ke [neon.com](https://neon.com) -> **Create project** (nama bebas,
   mis. `test-skill`), pilih wilayah terdekat (mis. Singapore).
2. Setelah dibuat, panel **Connect** menampilkan connection string
   (`postgresql://...neon.tech/neondb?sslmode=require`). Ini kredensial **OWNER**
   - hanya untuk alat CLI di komputer Anda, **tidak** untuk frontend.
3. Simpan string tersebut (salin pilihan **Pooled connection** bila ada).

## Langkah 2 - Siapkan Database & Akun Superadmin (di komputer Anda)

Butuh Node.js 18+. Di folder repositori:

```bash
cd api
cp .env.example .env        # lalu isi DATABASE_URL = connection string OWNER dari Neon
npm install
npm run migrate             # membuat 20 tabel + seluruh fungsi backend ts_*
npm run seed                # peran + pengaturan sistem
npm run superadmin -- --username admin --email admin@dinkes.kukar.go.id
#  -> kata sandi sementara superadmin TAMPIL SEKALI di layar; simpan!
npm run approle -- --write  # membuat peran TERBATAS ts_app dan menulis
                            # DATABASE_URL-nya otomatis ke assets/js/config.js
```

`npm run approle` mencetak koneksi seperti:

```
postgresql://ts_app:KATA-SANDI-PANJANG@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

`--write` memasukkannya ke `assets/js/config.js` (baris `DATABASE_URL:`). Peran `ts_app`
inilah yang dipakai peramban pengunjung; ia **tidak** punya akses langsung ke
tabel apa pun - hanya boleh memanggil fungsi backend yang memeriksa sesi/peran.

> Hapus isi `DATABASE_URL` di `api/.env` setelah selesai, atau biarkan - `.env`
> diabaikan Git (lihat `.gitignore`) dan tidak ikut ke GitHub.

## Langkah 3 - Push ke GitHub

```bash
# di folder root repositori
git init                # bila belum
git add .
git commit -m "TEST-SKILL: GitHub Pages + Neon backend"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

**Perhatian:** jangan commit perubahan lain ke `assets/js/config.js` selain nilai
DATABASE_URL ts_app; dan JANGAN PERNAH menaruh DATABASE_URL owner di situ.

## Langkah 4 - Aktifkan GitHub Pages

1. Buka repositori di GitHub -> **Settings** -> **Pages**.
2. **Source**: `Deploy from a branch`; **Branch**: `main`; **Folder**: `/ (root)`. Save.
3. Tunggu 1-2 menit. Alamat aplikasi:
   `https://USERNAME.github.io/NAMA-REPO/`
   (berkas `.nojekyll` sudah ada di repositori sehingga folder `assets/js/` disajikan apa adanya.)

## Langkah 5 - Login Pertama

1. Buka alamat Pages di peramban; splash 3 detik -> halaman login.
2. Masuk `admin` + kata sandi sementara dari Langkah 2.
3. Sistem **menwajibkan** ganti kata sandi -> isi kata sandi baru yang kuat.
4. Buat akun peserta/penguji lewat menu **Manajemen Akun** (kata sandi sementara
   ditampilkan sekali kepada pengguna terkait).

---

## Update Aplikasi Setelahnya

```bash
git add . && git commit -m "perubahan" && git push
```

GitHub Pages otomatis menerbitkan ulang (~1 menit). Perubahan `api/db/backend.sql`
atau `schema.sql` perlu dijalankan ulang di komputer: `npm run migrate`.

## Mengganti Kredensial ts_app

Jalankan `npm run approle -- --write` kapan pun; kata sandi ts_app baru dibuat dan
`assets/js/config.js` diperbarui. Commit + push `assets/js/config.js` setelahnya. Semua sesi yang
sedang berjalan tetap valid (kredensial ts_app hanya milik koneksi, bukan sesi pengguna).

## Menambah Superadmin Baru / Reset Kata Sandi

Lihat [SUPERADMIN-ACCESS.md](SUPERADMIN-ACCESS.md) (`npm run superadmin`).

## Pemecahan Masalah

| Gejala | Penyebab & Solusi |
| --- | --- |
| "Aplikasi belum terhubung ke database Neon" | `assets/js/config.js` masih berisi nilai `GANTI-...` -> jalankan `npm run approle -- --write`, commit & push. |
| "Tidak dapat menghubungi database Neon" | Internet mati, DATABASE_URL salah, atau project Neon di-suspend. Buka console Neon dan pastikan project aktif (Free plan auto-suspend; membuka console/permintaan pertama mengaktifkan kembali). |
| "Username atau kata sandi salah" saat pertama | Kata sandi sementara sudah pernah tampil/berubah -> `npm run superadmin -- --reset admin`. |
| Halaman 404 di GitHub Pages | Pages belum aktif atau folder bukan `/ (root)`; pastikan `.nojekyll` ikut ter-push. |
| `npm run migrate` gagal | `DATABASE_URL` di `api/.env` salah/kosong; gunakan connection string OWNER (bukan ts_app). |
| Ekspor XLSX gagal, CSV jalan | Pustaka `assets/js/vendor/xlsx.min.js` gagal termuat (CDN/jaringan); muat ulang halaman. |
| Lupa kata sandi peserta/penguji | Superadmin: menu Manajemen Akun -> Reset Kata Sandi. |

## Catatan Keamanan

Nilai `DATABASE_URL ts_app` berada di frontend sehingga dapat dilihat setiap
pengunjung. Risiko ini dimitigasi dengan peran DB terbatas: `ts_app` tidak punya
hak akses tabel; penyerang yang menyalin URL hanya bisa memanggil fungsi backend
yang tetap menuntut login yang sah, memeriksa peran di dalam database, dan
mencatat audit. Lihat [DEPLOYMENT.md](DEPLOYMENT.md) bagian keamanan untuk rincian.
