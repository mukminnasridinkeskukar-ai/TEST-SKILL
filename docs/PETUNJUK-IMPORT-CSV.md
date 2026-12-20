# Petunjuk Fitur: Upload Massal CSV & Foto Massal (ZIP) — Profil Pelamar

Fitur ini **khusus Superadmin**. Penguji hanya dapat melihat profil; akun
Peserta tidak melihat menu sama sekali.

## A. Upload Massal CSV

**Lokasi:** halaman **Profil Pelamar** → tombol **Upload Massal CSV**
(bersebelahan dengan tombol *Tambah Profil Pelamar*).

### Alur
1. **Download Template CSV** — header resmi 30 kolom (tanpa baris contoh).
2. Isi satu pelamar per baris. Kolom opsional boleh dikosongkan; **jangan
   mengarang data** yang tidak tersedia.
3. **Pilih File CSV** → sistem memeriksa header (berkas dengan header berbeda
   **ditolak** dengan daftar kolom yang kurang/tidak dikenal).
4. **Pratinjau** tampil: ringkasan (Total / Valid / Tidak Valid / Duplikat /
   Peringatan), tabel status per baris, dan alasan kesalahan lengkap.
   *Tidak ada data tersimpan pada tahap ini.*
5. Pilih **kebijakan duplikat**:
   - **Lewati** (disarankan): profil yang sudah terdaftar tidak diubah;
   - **Perbarui**: profil yang cocok ditimpa data CSV — kolom keterangan
     menampilkan daftar kolom yang akan berubah (foto tidak pernah berubah).
6. **Impor** → konfirmasi → proses berjalan per 200 baris dengan indikator
   kemajuan → **Laporan Hasil Impor**.
7. Unduh **Laporan CSV** dan/atau **Data Gagal CSV** (memuat nomor baris CSV
   dan alasan gagal untuk perbaikan berkas).

### Ketentuan isi kolom
| Ketentuan | Detail |
|---|---|
| Tanggal | `YYYY-MM-DD` (disarankan); `DD/MM/YYYY` dan `DD-MM-YYYY` juga diterima |
| NIK & Nomor HP | Tulis sebagai **teks** agar angka `0` di depan tidak hilang |
| IPK | Titik desimal (mis. `3.55`); koma (`3,55`) juga diterima; rentang 0–4 |
| Tahun lulus | 4 digit, 1960–2100 |
| Jenis kelamin | `L` / `P` (atau `Laki-laki` / `Perempuan`) |
| Gelar | `gelar_depan` + `gelar_belakang` digabung menjadi gelar pada profil |
| Formasi/Unit | Diperingatkan bila belum ada di data yang tersedia (tetap dapat disimpan) |
| Batas | Maksimal **1000 baris** dan **2 MB** per berkas CSV |

### Pencocokan duplikat (urutan prioritas)
1. **NIK** (bila diisi);
2. **Nomor registrasi** (bila NIK kosong);
3. **Nama lengkap + tanggal lahir** (bila keduanya terisi).
Duplikat **di dalam berkas** juga dideteksi: hanya baris pertama yang diimpor.

### Foto
CSV tidak membawa foto. Dua cara melengkapinya:
- **Alternatif A** — edit profil satu per satu melalui tombol *Edit Profil*
  (unggah foto dengan pratinjau, sama seperti input manual);
- **Alternatif B** — tombol **Foto Massal (ZIP)** (lihat bagian B).

## B. Foto Massal (ZIP)

**Lokasi:** halaman **Profil Pelamar** → tombol **Foto Massal (ZIP)**.

1. Susun foto **JPG/JPEG/PNG** (maks 2 MB per foto) ke dalam satu **ZIP**
   (maks 50 MB / 500 foto).
2. **Nama berkas tanpa ekstensi harus sama dengan nomor registrasi**, mis.
   `REG-2026-001.jpg` → pelamar bernomor registrasi `REG-2026-001`.
3. Sistem menampilkan hasil pencocokan: cocok, akan mengganti foto lama,
   tidak cocok, dan ditolak (ukuran/berkas rusak).
4. Berkas yang **tidak cocok tidak pernah dipasangkan** ke pelamar lain.
5. Konfirmasi ditampilkan secara khusus bila ada foto lama yang akan ditimpa.
6. Unggah berjalan satu per satu dengan indikator kemajuan, lalu **Laporan
   Foto Massal** (dapat diunduh sebagai CSV).

## C. Keamanan
- Seluruh validasi dijalankan ulang **di dalam database** (bukan hanya
  peramban); kebijakan impor diverifikasi server.
- Fungsi backend menolak peran selain Superadmin (TS403) dan sesi tanpa
  token (TS401); peran `ts_app` tetap tanpa akses tabel langsung.
- Impor dilakukan per baris dalam subtransaksi: baris yang gagal dilaporkan
  tanpa menggagalkan baris lain yang valid; tidak ada penyimpanan sebagian
  tanpa laporan transparan.
- Setiap penambahan/perbaruan/penghapusan tercatat pada **audit_logs**
  (aksi `APPLICANT_IMPORTED`, `APPLICANT_UPDATED`, `APPLICANT_IMPORT`).
- Laporan unduhan tahan **CSV formula injection** (sel `= + - @` diberi
  awalan kutip satu).
- Data sensitif tidak pernah disimpan di localStorage; berkas sementara
  hanya berada di memori peramban.
