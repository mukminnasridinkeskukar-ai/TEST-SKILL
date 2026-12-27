# TESTING CHECKLIST - TEST-SKILL (GitHub Pages + Neon)

Checklist pemeriksaan manual sebelum digunakan dinas. Pengujian otomatis yang
sudah dilakukan saat pengembangan: 148 skenario end-to-end lulus (auth, RBAC,
penilaian, koreksi, laporan, audit, avatar, ekspor CSV/XLSX) - lihat bagian bawah.

## 1. Infrastruktur

- [ ] Neon project aktif; connection string owner terisi di `api/.env` (lokal).
- [ ] `npm run migrate` selesai: "Skema 21 tabel TEST-SKILL siap (termasuk applicant_profiles)" + fungsi ts_* >= 86 + seed master data (55 skill, 799 kompetensi, 3995 indikator) terpasang.
- [ ] `npm run verify:master` melaporkan "semua pemeriksaan LOLOS".
- [ ] `npm run approle -- --write` menulis DATABASE_URL `ts_app` ke `assets/js/config.js`.
- [ ] `assets/js/config.js` TIDAK berisi kredensial owner.
- [ ] Git push sukses; GitHub Pages aktif (branch `main`, folder root); `.nojekyll` ikut ter-push.
- [ ] `https://USERNAME.github.io/REPO/` membuka splash lalu login (bukan README/404).

## 1b. Skill Test Pelamar (modul baru - wajib diuji)

- [ ] `npm run migrate` mencantumkan "db/skilltest-applicant-scoring.sql (modul Skill Test Pelamar) selesai"
      dan jumlah tabel 28 (21 lama + 7 tabel skilltest_*).
- [ ] Superadmin > Skill Test Pelamar > Instrumen: tambah jenis test + komponen (bobot),
      total bobot aktif = 100; komponen yang sudah dipakai dinilai tidak dapat dihapus.
- [ ] Superadmin: "Tugaskan Penguji" - pilih pelamar + jenis test + 3 penguji; penugasan
      ganda dan penguji ke-4 ditolak (pesan kesalahan jelas).
- [ ] Superadmin: "Atur Pelaksanaan" - tanggal, jam mulai/selesai, lokasi, ruangan (WITA).
- [ ] Penguji 1, 2, 3 login di perangkat/atribut berbeda; ketiganya melihat pelamar yang sama
      di menu Skill Test Pelamar; masing-masing membuka lembar sendiri.
- [ ] Ketiga penguji menginput nilai secara BERSAMAAN dan menekan Simpan Draf hampir bersamaan:
      semua berhasil, tidak ada error, tidak ada nilai tertimpa.
- [ ] Reload halaman pada ketiga penguji: nilai masing-masing tetap tersedia (85/90/80).
- [ ] Validasi: nilai > maksimum dan nilai negatif ditolak; komponen kosong menolak finalisasi.
- [ ] Penguji 1 finalisasi -> rekap rata-rata = 85 label Sementara (1/3); status "Sebagian
      Penguji Selesai".
- [ ] Penguji 2 finalisasi -> rata-rata = (85+90)/2 = 87,5 Sementara (2/3, pembagi 2 bukan 3).
- [ ] Penguji 3 finalisasi -> rata-rata = (85+90+80)/3 = 85 label FINAL (3/3); status
      "Seluruh Penguji Selesai"; hasil akhir Kompeten (standar 75).
- [ ] Lembar final TERKUNCI; koreksi hanya setelah Superadmin "Izinkan Koreksi" dengan alasan;
      setelah koreksi, rata-rata terkalkulasi ulang otomatis.
- [ ] PDF individual: setiap penguji mengunduh PDF sendiri
      (`SKILLTEST_<NamaPelamar>_<NamaPenguji>.pdf`): identitas A-F lengkap, nilai sama
      persis dengan database, waktu/tempat pelaksanaan tampil, area tanda tangan basah luas,
      dokumen dapat dibuka/dicetak di desktop, tablet, dan ponsel.
- [ ] PDF dari lembar DRAF berwatermark SEMENTARA dan status "DRAF / BELUM DIFINALISASI".
- [ ] Penguji tidak dapat membuka/mengubah lembar penguji lain (uji langsung lewat URL;
      ditolak TS403 dari database).
- [ ] Superadmin dapat melihat seluruh rekap, nilai tiap penguji, mengakses semua PDF,
      dan mengekspor rekap (CSV/Excel).
- [ ] Audit Log memuat aksi SKILLTEST_* (penugasan, draf, finalisasi, koreksi, final manual).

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
- [ ] Master Data Skill: 55 skill (satu per kategori/area kompetensi, 9 profesi) tampil dengan kategori profesi, total bobot 100%, status Aktif; buat skill baru + komponen, edit, hapus (soft bila beriwayat) tetap berfungsi.
- [ ] Master Kompetensi: 799 kompetensi (kode APT-01.01 s.d. RAD-07.xx) tampil; setiap kompetensi memiliki 5 indikator standar yang sama (Belum dinilai, Belum kompeten, Perlu pembinaan, Kompeten, Sangat kompeten) dengan urutan 1-5; pencarian kode/nama berfungsi.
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

---

## Checklist Uji Master Data Kompetensi & Skill (Superadmin)

> Dijalankan pada produksi setelah `api/db/seed-master-kompetensi.sql` diterapkan
> (via `npm run seed:master` atau Neon SQL Editor). Semua butir dari akun Superadmin.

1. [ ] Menu Master Data Skill: total 55 skill aktif (filter pencarian "APT-" menampilkan 6 skill Apoteker; "RAD-" menampilkan 7 skill Radiografer).
2. [ ] Setiap skill memiliki kategori = nama profesi (Apoteker, Elektromedis, Bidan, Perawat, Dokter, Dokter Gigi, Fisioterapis, Penata Anestesi, Radiografer).
3. [ ] Setiap skill menampilkan chip "Total Bobot 100%" (hijau) dan jumlah komponen sesuai sumber data (mis. BID-05 = 8 komponen).
4. [ ] Modal Komponen: bobot terdistribusi rata, nilai maksimal 100, urutan 1..n, total tepat 100.00.
5. [ ] Menu Master Kompetensi: total 799 kompetensi aktif; pencarian "APT-01.01", "TEM-06.07", "RAD-06.20" menemukan baris dengan nama & deskripsi sesuai berkas MASTER KOMPETENSI.
6. [ ] Modal Indikator pada SEMUA kompetensi yang diperiksa (acak minimal 10, termasuk data lama seperti "Pemindahan pasien"): selalu 5 indikator sama dengan urutan 1-5 - Belum dinilai, Belum kompeten, Perlu pembinaan, Kompeten, Sangat kompeten - beserta standar masing-masing.
7. [ ] Tidak ada indikator lama/berbeda tersisa pada kompetensi yang belum memiliki riwayat penilaian.
8. [ ] Audit Log memuat aksi MASTER_DATA_SEEDED dengan ringkasan jumlah data.
9. [ ] `npm run verify:master` (DATABASE_URL owner) melaporkan "semua pemeriksaan LOLOS".
10. [ ] Menjalankan ulang `npm run seed:master` TIDAK menduplikasi data (jumlah tetap 55/799/3995).
11. [ ] Alur ujian tetap berjalan: penetapan skill baru ke peserta, lembar penilaian menampilkan komponen + 5 indikator per kompetensi, simpan draf & finalisasi sukses.

### Hasil verifikasi pengembangan (lingkungan lokal, PostgreSQL 17)
- `npm run migrate` dari nol: 21 tabel + 92 fungsi + seed master sukses.
- `npm run seed:master` dijalankan 2x: idempoten (55 skill, 799 kompetensi, 799 komponen, 3995 indikator - tanpa duplikasi).
- `npm run verify:master`: semua pemeriksaan LOLOS (bobot 100 semua skill; 5 indikator standar di 799/799 kompetensi; 0 indikator non-standar).
- E2E browser (frontend asli + proxy SQL lokal): login Superadmin, menu Master Data Skill & Master Kompetensi tampil, modal Indikator identik dengan tampilan acuan (5 indikator, urutan 1-5).
