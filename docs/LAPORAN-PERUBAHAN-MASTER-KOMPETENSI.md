# Laporan Perubahan — Master Data Skill & Kompetensi (9 Profesi)

**Platform:** TEST-SKILL — Dinas Kesehatan Kabupaten Kutai Kartanegara
**Tanggal:** 21 Desember 2026
**Permintaan:** (1) memasukkan seluruh master data skill dan master kompetensi ke
menu yang sudah ditetapkan mengikuti pola yang berjalan, sumber data berkas
`MASTER KOMPETENSI.xlsx`; (2) menggunakan indikator yang sama untuk **semua**
kompetensi, mengikuti tampilan modal Indikator pada menu Master Kompetensi.

## 1. Ringkasan
Seluruh isi berkas `MASTER KOMPETENSI.xlsx` (9 profesi SDM Kesehatan) dimuat ke
master data aplikasi melalui **satu berkas seed SQL aditif dan idempoten**:
**55 skill uji** pada menu *Master Data Skill* (satu skill per kategori/area
kompetensi, kategori = nama profesi, bobot komponen rata dengan total tepat
100.00, standar kelulusan 75), **799 master kompetensi** pada menu *Master
Kompetensi* (kode, nama, dan deskripsi persis sesuai sumber), **799 baris
komponen skill**, serta **3.995 indikator** — setiap kompetensi (termasuk data
lama) memiliki **lima indikator standar yang sama** dengan urutan 1-5:
*Belum dinilai, Belum kompeten, Perlu pembinaan, Kompeten, Sangat kompeten*,
lengkap dengan standar/kriteria masing-masing, sesuai tangkapan layar acuan.
Tidak ada perubahan frontend, fungsi backend, skema tabel, maupun data lama.

## 2. Sumber Data dan Pemetaan
| Profesi (sheet) | Kategori/area (bagian 1) | Kompetensi (bagian 2) | Kode skill | Kode kompetensi |
|---|---|---|---|---|
| Apoteker | 6 | 56 | APT-01..06 | APT-01.01 .. APT-06.12 |
| Elektromedis | 7 | 64 | TEM-KAT-01..07 | TEM-01.01 .. TEM-07.10 |
| Bidan | 6 | 41 | BID-01..06 | BID-01.01 .. BID-06.xx |
| Perawat | 5 | 71 | PWT-01..05 | PER-01.01 .. PER-05.xx |
| Dokter | 7 | 86 | DU-01..07 | DOK-01.01 .. DOK-07.xx |
| Dokter Gigi | 5 | 97 | DG-01..05 | DG-01.01 .. DG-05.xx |
| Fisioterapis | 7 | 117 | FIS-01..07 | FIS-01.01 .. FIS-07.xx |
| Penata Anestesi | 5 | 113 | PAN-01..05 | PAN-01.01 .. PAN-05.xx |
| Radiografer | 7 | 154 | RAD-01..07 | RAD-01.01 .. RAD-07.xx |
| **Total** | **55** | **799** | | |

- **Master Data Skill** = "1. Master Kategori Kompetensi" (area kompetensi).
  `code` = kode kategori pada sumber, `name` = nama area, `category` = nama
  profesi (sheet), `description` = deskripsi area pada sumber, standar 75.
- **Komponen skill** = "2. Master Kompetensi dan Deskripsi": setiap kompetensi
  menjadi komponen (`skill_competencies`) pada skill kategori asalnya, bobot
  rata 2 desimal (komponen terakhir menutup selisih agar total **100.00**),
  nilai maksimal 100, urutan sesuai sumber.
- **Master Kompetensi** = seluruh baris kompetensi: `code` = kode sumber,
  `name` = nama, `description` = deskripsi, status Aktif.
- Baris bukan kompetensi pada sumber (catatan penjelas, sub-judul penomoran
  "1. Asuhan Kepenataan Pra-Anestesi" dst., dan 4 baris referensi alat ALM-05..
  ALM-08 pada sheet Elektromedis) **tidak** dimuat.

## 3. Berkas
**Baru:** `api/db/seed-master-kompetensi.sql` (seed data), `api/db/seed-master.js`
(_runner_ CLI), `api/db/verify-master.js` (verifikasi pasca-terap).
**Diubah:** `api/db/migrate.js` (seed ikut dijalankan saat migrasi — tetap
idempoten), `api/package.json` (skrip `seed:master`, `verify:master`),
`docs/TESTING-CHECKLIST.md` (butir master data).
**Tidak diubah:** `index.html`, `assets/js/app.js`, `assets/js/app-api.js`,
`assets/js/config.js`, `api/db/schema.sql`, `api/db/backend.sql`, seluruh fungsi
backend, sistem login/peran, dan desain tampilan.

## 4. Database
Tanpa tabel baru, tanpa perubahan skema/kolom/fungsi — **data saja**:
- `skills` +55, `competencies` +799, `skill_competencies` +799,
  `competency_indicators` +3.995 (799 x 5);
- Indikator standar ditambahkan ke **semua kompetensi aktif** yang belum
  memilikinya (termasuk data lama seperti "Pemindahan pasien" — karena sudah
  cocok, tidak berubah); urutan dinormalkan ke 1-5;
- Indikator non-standar dihapus **hanya bila tidak dirujuk** oleh riwayat
  penilaian mana pun (`exam_assessments.checklist_state`) — riwayat penilaian
  tidak pernah rusak;
- Semua insert ber-guard `NOT EXISTS` → **idempoten** (dijalankan berulang
  tidak menduplikasi, tidak mengubah data yang sudah ada);
- Diakhiri satu baris audit `MASTER_DATA_SEEDED` (ringkasan jumlah) pada
  `audit_logs`;
- Berbungkus `BEGIN; ... COMMIT;` — atomik, gagal berarti tidak ada yang terpasang.

## 5. Isi Lima Indikator Standar (sama untuk semua kompetensi)
| Urutan | Indikator | Standar / Kriteria |
|---|---|---|
| 1 | Belum dinilai | Kompetensi belum menjalani proses penilaian. |
| 2 | Belum kompeten | Peserta belum memenuhi standar kompetensi. |
| 3 | Perlu pembinaan | Peserta sudah memiliki kemampuan dasar tetapi masih membutuhkan peningkatan. |
| 4 | Kompeten | Peserta telah memenuhi standar penilaian. |
| 5 | Sangat kompeten | Peserta menunjukkan penguasaan keterampilan yang sangat baik. |

## 6. Hasil Pengujian
| Lapisan | Cakupan | Hasil |
|---|---|---|
| Parse sumber | 9 sheet -> 55 kategori + 799 kompetensi; kode unik; kategori-kompetensi terhubung semua; tidak ada duplikat | PASS |
| Migrasi dari nol (PostgreSQL 17 lokal) | `npm run migrate` (schema + backend + profil pelamar + impor CSV + seed master): 21 tabel, 92 fungsi, seed sukses | PASS |
| Idempotensi | `npm run seed:master` dijalankan 2x: jumlah tetap 55/799/799/3.995 | PASS |
| Verifikasi data (`npm run verify:master`) | total bobot 100.00 semua skill; semua skill berkomponen; 5 indikator standar di 799/799 kompetensi; 0 indikator non-standar; semua skill berkategori | PASS |
| Backend (fungsi `ts_*`) | login + ganti sandi wajib; `ts_competencies_list` total 799 (indicator_count=5); `ts_skills_list` total 55 (weight_total=100%); detail skill/kompetensi sesuai | PASS |
| E2E browser (frontend asli) | login Superadmin; menu Master Data Skill & Master Kompetensi tampil; modal Indikator identik dengan tangkapan layar acuan (5 indikator, urutan 1-5, form Tambah Indikator) | PASS |
| Audit | 2 baris `MASTER_DATA_SEEDED` tercatat (sesuai 2x eksekusi) | PASS |

## 7. Penerapan di Produksi (Neon)
Pilih **satu** dari dua cara:

**Cara A — Neon SQL Editor (paling cepat):**
1. Buka Neon Console → database `neondb`, branch main → **SQL Editor**.
2. Salin seluruh isi `api/db/seed-master-kompetensi.sql` → **Run**.
3. Selesai. Verifikasi lewat aplikasi (menu Master Data Skill & Master
   Kompetensi) atau jalankan Cara B langkah 3.

**Cara B — CLI di komputer (DATABASE_URL owner):**
1. `cd api && npm install`
2. `npm run seed:master`
3. `npm run verify:master` → harus "semua pemeriksaan LOLOS".
4. Frontend tidak berubah — **tidak perlu push** ke GitHub Pages.
5. Cek Audit Log: aksi `MASTER_DATA_SEEDED`.

Catatan: `npm run migrate` di produksi juga aman — seed ikut dijalankan dan
bersifat idempoten (data yang sudah ada dilewati).

## 8. Keamanan
- Seed berjalan dengan DATABASE_URL **owner** (CLI/SQL Editor); peran terbatas
  `ts_app` tidak mendapat hak baru (tidak ada perubahan GRANT/REVOKE).
- Tidak ada kredensial di dalam berkas seed; tidak ada koneksi keluar dari
  database; idempoten sehingga tidak berisiko pada pengulangan.
- Riwayat penilaian terlindungi: indikator yang sudah dirujuk
  `checklist_state` tidak pernah dihapus.
