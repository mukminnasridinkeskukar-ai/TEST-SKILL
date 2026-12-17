# SUPERADMIN ACCESS - Akun Superadmin

Alat CLI ini berjalan di komputer Anda langsung ke database Neon (memerlukan
DATABASE_URL **owner** di `api/.env`), sehingga hanya pemilik database yang bisa
membuat/mengatur ulang akun superadmin. Tidak ada kredensial default di source code;
kata sandi ditampilkan **SEKALI** di layar lalu wajib diganti saat login pertama.

## Buat Superadmin Pertama

```bash
cd api
cp .env.example .env    # isi DATABASE_URL (owner dari Neon Console)
npm install
npm run superadmin -- --username admin --email admin@dinkes.kukar.go.id
```

Tanpa `--password`, sistem membuat kata sandi sementara yang kuat (memenuhi
kebijakan: huruf besar/kecil, angka, simbol, minimal 8 karakter) dan mencetaknya
sekali di terminal. Contoh output:

```
==================================================================
  SUPERADMIN BERHASIL DIBUAT
  Username : admin
  Kata sandi sementara : xK7m!pQ2vRz9        <- CONTOH FORMAT SAJA
  ...
  PENTING:
  - Kata sandi di atas HANYA tampil sekali di layar ini.
  - Saat login pertama, sistem MENWAJIBKAN mengganti kata sandi.
==================================================================
```

> **Catatan:** kata sandi pada contoh di atas hanya **ilustrasi format**; bukan
> kredensial bawaan. Kata sandi Anda berbeda dan hanya tampil di terminal Anda.

Opsi tambahan: `--password "KataSandiKuat1!"` dan `--name "Nama Lengkap"`.

## Reset Kata Sandi Superadmin (Lupa Kata Sandi)

```bash
npm run superadmin -- --reset admin
```

Kata sandi sementara baru dicetak sekali; `token_version` dinaikkan sehingga semua
sesi lama tidak berlaku. Bila username lupa: `npm run superadmin -- --list` menampilkan
daftar akun superadmin.

## Superadmin Kedua / Ketiga

Ulangi perintah pertama dengan username lain (mis. `--username admin2`). Diperlukan
minimal satu superadmin aktif; sistem menolak menonaktifkan/menghapus superadmin
terakhir dari UI.

## Semua Aksi Tercatat di Audit Log

`SUPERADMIN_CREATED`, `SUPERADMIN_PASSWORD_RESET` (CLI) serta seluruh aksi di UI
(ACCOUNT_CREATED, ACCOUNT_UPDATED, PASSWORD_RESET, ACCOUNT_DELETED, dsb.) dapat
diperiksa di menu **Audit Log** (login Superadmin).

## Alur Login Pertama

1. Buka aplikasi GitHub Pages -> login dengan username + kata sandi sementara.
2. Sistem memaksa penggantian kata sandi (layar terpisah, tidak bisa di-skip).
3. Setelah berhasil, dashboard Superadmin terbuka.
