# LAPORAN PERUBAHAN - Modul Skill Test Pelamar (Rebuild & Audit)

Tanggal: 27 Desember 2026
Lingkup: Rebuild, audit menyeluruh, perbaikan, dan optimalisasi platform TEST-SKILL
Dinas Kesehatan Kabupaten Kabupaten Kutai Kartanegara.

## 1. Hasil Audit Awal

Arsitektur yang sudah berjalan (frontend statis + backend PL/pgSQL di Neon PostgreSQL,
sesi server-side, RBAC di dalam database, audit trail) DIPERTAHANKAN seluruhnya.
Autentikasi tidak diubah. Seluruh fitur lama (peserta, penguji, superadmin, master data,
impor CSV, laporan) tidak dihapus dan lulus uji regresi.

Masalah utama yang ditemukan:

1. **Tidak ada modul penilaian skill test untuk pelamar.** Tabel `applicant_profiles`
   hanya menyimpan biodata; tidak ada nilai, penguji, kalkulasi, maupun laporan PDF
   untuk seleksi. Kebutuhan inti (3 penguji menilai 1 pelamar) belum tersedia.
2. **Model penilaian lama 1-penguji-per-skill** (`participant_skills.examiner_id` tunggal,
   `uq_participant_skills UNIQUE(participant_id, skill_id)`): secara struktural tidak
   memungkinkan tiga penguji menilai objek yang sama secara independen.
3. **`exam_results` UNIQUE(participant_id, skill_id)**: nilai penguji berikutnya menimpa
   penguji sebelumnya pada baris hasil yang sama - pola yang dilarang.
4. **Tidak ada PDF individual per penguji** sama sekali (hanya ekspor CSV/Excel rekap).
5. **Tidak ada kalkulasi rata-rata multi-penguji** dengan pembagi jumlah finalisasi.
6. Jadwal pelaksanaan bergantung penetapan penguji, tanpa ruangan dan tanpa kejelasan
   zona waktu resmi.
7. Waktu perangkat dipakai untuk penamaan berkas ekspor (bukan waktu pelaksanaan resmi).

## 2. Perubahan yang Dilakukan

### Database (`api/db/skilltest-applicant-scoring.sql` - idempoten)
- 7 tabel baru: `skilltest_types` (jenis/kategori), `skilltest_components` (instrumen:
  komponen, indikator, bobot, nilai maksimal), `skilltest_schedules` (pelaksanaan resmi
  per pelamar + jenis test; tanggal/jam lokal WITA), `skilltest_assignments` (penugasan,
  UNIQUE(pelamar, jenis, penguji) + trigger maksimal 3 penguji), `skilltest_scores`
  (lembar penilaian per penguji; UNIQUE per penugasan dan per kombinasi), 
  `skilltest_score_items` (nilai per komponen, snapshot instrumen, UNIQUE(score, komponen)),
  `skilltest_results` (rekap otomatis per pelamar + jenis test).
- Fungsi kalkulasi `_ts_skilltest_recalc`: atomik dengan row lock (`FOR UPDATE`); pembagi
  rata-rata = jumlah penguji yang telah finalisasi; status final otomatis saat seluruh
  penguji finalisasi atau saat penetapan final manual Superadmin.
- 18 fungsi backend `ts_skilltest_*` (SECURITY DEFINER, RBAC divalidasi di dalam
  database, seluruh aksi tercatat di `audit_logs`).
- Trigger penjaga instrumen: komponen yang sudah dipakai penilaian tidak dapat
  dihapus/dinonaktifkan (integritas snapshot).
- Katalog jenis test default (Praktik Klinis, OSCE) hanya di-insert bila kode belum ada.

### Backend penyimpanan nilai (`ts_skilltest_sheet_save`)
- Satu fungsi atomik untuk simpan draf dan finalisasi; lembar dikunci
  `SELECT ... FOR UPDATE`; validasi lengkap (komponen wajib terisi semua saat finalisasi,
  skor 0..maks, total bobot instrumen = 100); item ditulis ulang secara atomik dalam
  transaksi fungsi; rekap dihitung ulang di transaksi yang sama.
- Penguji lain yang menyimpan bersamaan tidak saling menunggu (lembar berbeda) dan
  tidak saling menimpa (baris berbeda + constraint unik).

### Frontend
- `assets/js/app-api.js`: 15 endpoint baru `/api/skilltest/*` (pemetaan ke fungsi DB).
- `assets/js/app.js`: menu + halaman baru:
  - Penguji: daftar penugasan (cari), lembar penilaian lengkap (identitas, pelaksanaan
    WITA, komponen + indikator, total berjalan, kesimpulan, Simpan Draf, Finalisasi,
    indikator penyimpanan, notifikasi toast, peringatan data belum tersimpan, PDF unduh
    + pratinjau).
  - Superadmin: rekapitulasi (filter, ekspor CSV/Excel), kelola per baris (nilai per
    penguji, PDF tiap penguji, otorisasi koreksi, final manual, hapus penugasan),
    penugasan penguji (maks 3), pelaksanaan (WITA), instrumen (jenis + komponen).
- `assets/js/pdf-skilltest.js` + vendor `jspdf.umd.min.js`, `jspdf.plugin.autotable.min.js`:
  generator Berita Acara PDF A4 individual per penguji dari data tersimpan.
- `index.html`: memuat pustaka PDF; `assets/css/style.css` tidak diubah strukturalnya
  (memakai kelas yang sudah ada).

### Perbaikan kecil lain
- Penomoran urut penguji (Penguji 1/2/3) dibuat deterministik
  (urut waktu penugasan, lalu nama penguji).

## 3. Pengujian (nyata, bukan visual)

- Backend otomatis: **82 skenario PASS, 0 FAIL** (lihat `hasil-uji-backend.log`):
  login 3 penguji; penugasan; input bersamaan 5 ronde; 18 penyimpanan paralel
  (6 pelamar x 3 penguji); persistensi setelah reload; validasi nilai; kalkulasi
  bertahap 85 -> 87,5 -> 85; RBAC negatif (lintas penguji, peserta, tanpa token);
  kunci finalisasi; koreksi berotorisasi; final manual; data PDF; audit log.
- Browser end-to-end (3 sesi browser berbeda menilai pelamar yang sama):
  input bersamaan + simpan serentak berhasil; reload mempertahankan 85/90/80;
  finalisasi bertahap menampilkan 85 (Sementara, 1/3) -> 87,5 (Sementara, 2/3) ->
  85 (FINAL, 3/3, Kompeten); tiga PDF diunduh dengan data penguji masing-masing;
  penguji 1 ditolak membuka lembar penguji 2 lewat URL; seluruh halaman lama lulus
  regresi (superadmin 10 halaman, penguji 8 halaman, tanpa error).
- PDF: teks dan tata letak diverifikasi (pdftotext + render gambar): kop instansi,
  bagian A-F, tabel rincian tidak terpotong, watermark SEMENTARA pada draf,
  area tanda tangan basah luas, ukuran berkas ~60 KB, nama file otomatis.

## 4. Yang Tidak Diubah
Autentikasi/sesi/cookie, peran & hak akses lama, master data skill & kompetensi peserta,
alur penilaian peserta lama, Profil Pelamar + impor CSV/ZIP, Laporan 8 jenis, Audit Log,
dashboard, ekspor CSV/Excel lama, struktur hosting (GitHub Pages + Neon).

## 5. Langkah Deploy ke Produksi (Neon)
1. Jalankan dari folder `api/` dengan DATABASE_URL owner:
   `npm install && npm run migrate` (migrasi baru idempoten, aman berulang).
2. Push repo (file frontend baru: app.js, app-api.js, pdf-skilltest.js, vendor jsPDF,
   logo-pdf.png, index.html). `config.js` tidak berubah (tetap koneksi ts_app).
3. Ikuti tambahan checklist di `docs/TESTING-CHECKLIST.md` bagian 1b.
