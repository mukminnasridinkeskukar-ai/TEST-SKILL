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
