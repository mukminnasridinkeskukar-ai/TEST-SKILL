# TESTING CHECKLIST - TEST-SKILL (GitHub Pages + Neon)

Checklist pemeriksaan manual sebelum digunakan dinas. Pengujian otomatis yang
sudah dilakukan saat pengembangan: 148 skenario end-to-end lulus (auth, RBAC,
penilaian, koreksi, laporan, audit, avatar, ekspor CSV/XLSX) - lihat bagian bawah.

## 1. Infrastruktur

- [ ] Neon project aktif; connection string owner terisi di `api/.env` (lokal).
- [ ] `npm run migrate` selesai: "Skema 21 tabel TEST-SKILL siap (termasuk applicant_profiles)" + fungsi ts_* >= 86.
- [ ] `npm run approle -- --write` menulis DATABASE_URL `ts_app` ke `assets/js/config.js`.
- [ ] `assets/js/config.js` TIDAK berisi kredensial owner.
- [ ] Git push sukses; GitHub Pages aktif (branch `main`, folder root); `.nojekyll` ikut ter-push.
- [ ] `https://USERNAME.github.io/REPO/` membuka splash lalu login (bukan README/404).

## 2. Autentikasi & Sesi

- [ ] Login salah: pesan "Username atau kata sandi salah."
- [ ] 5x login gagal -> akun/username terkunci 15 menit ("Coba lagi dalam N menit").
- [ ] Login pertama superadmin -> dipaksa ganti kata sandi (tidak bisa di-skip).
- [ ] Kebijakan kata sandi diterapkan (minimal 8, besar/kecil/angka/simbol; berbeda dari lama).
- [ ] Tutup tab lalu buka ulang -> sesi hilang (login ulang; token di sessionStorage 8 jam).
- [ ] Ganti kata sandi -> sesi lama di perangkat lain tidak berlaku.

## 3. Superadmin

- [ ] Manajemen Akun: buat peserta & penguji (kata sandi sementara tampil sekali);
      username ganda ditolak; reset kata sandi berfungsi; soft delete untuk akun beriwayat.
- [ ] Master Data Skill: buat skill + 4 komponen (bobot 20/20/40/20, nilai maksimal),
      peringatan total bobot, edit, hapus (soft bila beriwayat).
- [ ] Master Kompetensi: kompetensi + indikator; indikator tampil saat penilaian.
- [ ] Manajemen Ujian: penugasan penguji-peserta (ganda ditolak), jadwal, edit jadwal.
- [ ] Otorisasi koreksi: wajib alasan >= 10 karakter; penguji dapat memfinalisasi ulang;
      correction_count naik; riwayat koreksi tampil di detail hasil.
- [ ] Manajemen Hasil: filter status/skill/tanggal berfungsi.
- [ ] Laporan k1-k8 tampil; ekspor CSV & XLSX (hanya Superadmin) menghasilkan berkas
      dengan data benar; print/PDF via tombol cetak.
- [ ] Audit Log: filter aksi/peran/tanggal/pencarian; detail menampilkan data lama/baru;
      tidak ada kata sandi di deskripsi/JSON.
- [ ] Pengaturan: ubah standar kelulusan/batas avatar/lockout (validasi min-max berjalan).

## 4. Penguji

- [ ] Dashboard penguji: statistik peserta ditugaskan, sedang diuji, selesai.
- [ ] Peserta Uji: hanya peserta yang ditugaskan (peserta lain -> ditolak).
- [ ] Penetapan Skill: pilih skill + tanggal/jam/lokasi; penetapan ulang skill aktif
      dilewati; skill `perlu_uji_ulang` dapat diaktifkan kembali; ubah jadwal sebelum selesai.
- [ ] Penilaian: mulai sesi; lembar penilaian menampilkan komponen + indikator (checklist);
      nilai per komponen divalidasi (0..maks); simpan draf; total berjalan sesuai bobot.
- [ ] Finalisasi: konfirmasi; hasil tersinkron ke peserta; nilai terkunci (423 bila diubah).
- [ ] Koreksi (setelah otorisasi): banner Mode Koreksi Aktif; finalisasi ulang; audit tercatat.

## 5. Peserta

- [ ] Dashboard: ringkasan skill/status, jadwal terdekat, kelengkapan biodata, ringkasan hasil.
- [ ] Biodata: validasi NIK 16 digit, tanggal YYYY-MM-DD, gender L/P, HP, email; NIP opsional;
      perubahan tercatat di audit (BIODATA_UPDATED).
- [ ] Avatar: unggah JPG/PNG (maks 2 MB); tampil di dashboard/topbar; avatar lama diganti.
- [ ] Daftar Skill: skill yang ditetapkan + jadwal (read-only).
- [ ] Hasil Ujian: skor total, standar, status, komponen (bobot), catatan penguji.

## 6. RBAC (mengakses dengan sesi peran salah)

- [ ] Peserta tidak bisa: Manajemen Akun, Audit Log, Laporan, CRUD skill/kompetensi,
      endpoint penguji, hasil peserta lain.
- [ ] Penguji tidak bisa: Manajemen Akun, CRUD master data, laporan, audit.
- [ ] Peserta tidak bisa melihat/mengakses menu Profil Pelamar (UI, URL langsung, API, blob foto).
- [ ] Penguji hanya read-only pada Profil Pelamar (tanpa tombol tambah/ubah/hapus; API menolak TS403).
- [ ] Ekspor laporan/hasil -> Superadmin saja.

## 7. Responsif & Browser

- [ ] Desktop (1440px), laptop (1280px), tablet (768px), Android (390px), iPhone (375px):
      sidebar menjadi drawer, tabel tergulir, tidak ada teks terpotong.
- [ ] Chrome & Edge terbaru diuji; Firefox/Safari Android tetap fungsional.

## 8. Pengujian Otomatis (telah lulus saat pengembangan)

| Kelompok | Cakupan | Hasil |
| --- | --- | --- |
| Autentikasi | lockout, wajib ganti sandi, kebijakan sandi, sesi | PASS |
| Master data | skill, kompetensi, indikator, komponen + validasi | PASS |
| Akun | CRUD, reset, hapus hard/soft, proteksi superadmin terakhir | PASS |
| Penilaian | draf, bobot 20/20/40/20, skor 82, finalisasi, kunci 423 | PASS |
| Koreksi | otorisasi, revisi, correction_count, riwayat | PASS |
| RBAC | 8 uji lintas peran (403) | PASS |
| Laporan | k1-k8, ekspor CSV/XLSX (header PK), audit ekspor | PASS |
| Avatar | unggah PNG ke file_blobs, hydrasi data URL, hapus blob lama | PASS |
| Audit | >= 20 kejadian; tanpa kata sandi di log; hash bcrypt | PASS |
| Profil Pelamar | 34 uji DB: CRUD superadmin; read-only penguji; tolak peserta (TS403) &
|                sesi palsu (TS401); unggah/ganti foto (sha256 byte-identik); blob lama
|                terhapus; foto persisten setelah login ulang; pencarian nama/NIK/profesi/
|                formasi/unit; filter gabungan; pagination; validasi input; audit trail;
|                tabel applicant_profiles terkunci untuk ts_app | PASS |
| Profil Pelamar (E2E) | UI 3 peran via browser: kartu + foto asli, popup detail lengkap,
|                pratinjau sebelum simpan, edit, hapus berkonfirmasi, foto tetap tampil
|                setelah refresh, desktop/tablet/mobile, tanpa error konsol | PASS |

Menjalankan ulang suite otomatis di komputer (opsional, butuh PostgreSQL lokal):
lihat skrip di folder pengembangan; alur inti: `fake-neon-proxy.mjs` (proxy /sql)
+ `run-e2e.mjs`.

---

## Checklist Uji Fitur Impor Massal CSV & Foto Massal ZIP (Superadmin)

> Dijalankan pada produksi setelah migrasi `api/db/applicant-import.sql`
> diterapkan dan frontend terbit. Semua butir dilakukan dari akun sesuai peran.

1. [ ] Download template CSV berhasil; berisi 30 kolom header, tanpa baris contoh.
2. [ ] Upload CSV valid berhasil: pratinjau tampil, impor berjalan, laporan menunjukkan "Ditambahkan" sesuai jumlah baris.
3. [ ] Upload CSV dengan header tidak sesuai ditolak dengan pesan jelas (daftar kolom kurang / tidak dikenal).
4. [ ] Baris kosong dan baris tidak valid teridentifikasi dengan alasan pada pratinjau, tidak ikut diimpor.
5. [ ] NIK dan nomor HP dengan angka 0 di depan tersimpan dan tampil utuh (periksa popup detail).
6. [ ] Duplikat terdeteksi (NIK / nomor registrasi / nama + tanggal lahir) dan ditandai DUPLIKAT dengan nama profil sumber.
7. [ ] Kebijakan "Lewati duplikat" berjalan: data lama tidak berubah, laporan menunjukkan "Dilewati".
8. [ ] Kebijakan "Perbarui data" berjalan setelah konfirmasi: kolom berubah sesuai CSV, foto dan pembuat data tetap.
9. [ ] Data hasil impor langsung tampil pada daftar kartu Profil Pelamar.
10. [ ] Popup detail menampilkan seluruh data hasil impor (kelompok A-D lengkap, kolom kosong tampil "-").
11. [ ] Foto dapat dilengkapi: manual via edit profil, dan massal via ZIP (nama berkas = nomor registrasi); berkas tak cocok tidak dipasangkan; foto lama ditimpa hanya setelah konfirmasi.
12. [ ] Laporan hasil impor dan daftar data gagal dapat diunduh (CSV berisi nomor baris + alasan).
13. [ ] Penguji/Pewawancara tidak melihat tombol Upload Massal CSV / Foto Massal; panggilan langsung endpoint impor ditolak (403/TS403); Peserta juga ditolak.
14. [ ] Fitur input manual yang sudah ada (tambah, edit, hapus, foto, pratinjau) tetap berfungsi normal.
15. [ ] Tidak ada data lama yang hilang atau berubah tanpa persetujuan (verifikasi jumlah kartu sebelum/sesudah impor; audit log memuat aksi impor).

### Hasil uji otomatis (lingkungan pengembangan, backend stub)
- Unit `import-utils.js`: 35/35 PASS (parser CSV, header, validasi, NIK/HP nol depan,
  tanggal, duplikat dalam berkas, formula injection, laporan).
- E2E Chromium (alur UI asli, backend stub): 41/41 PASS (template, header ditolak,
  pratinjau, kebijakan lewati/perbarui, konfirmasi, laporan, foto ZIP).
- Validasi SQL: seluruh statement + 6 badan fungsi PL/pgSQL baru lolos parser
  PostgreSQL asli (libpg_query); fungsi Profil Pelamar lama sebagai pembanding.
