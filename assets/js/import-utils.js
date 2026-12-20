/* ==========================================================================
   TEST-SKILL - Utilitas Impor Massal Profil Pelamar (CSV) & Foto ZIP
   --------------------------------------------------------------------------
   Berkas murni (tanpa dependensi DOM): parser CSV, validasi lokal, penanda
   duplikat, pembangun template & laporan CSV (aman dari formula injection).
   Dipakai oleh app.js (fitur khusus Superadmin). Dites via Node juga.
   ========================================================================== */
'use strict';

(function (root) {
  /* ------------------------- Definisi kolom template ---------------------- */
  /* key = header CSV resmi; db = kolom database; req = wajib?; maxlen */
  const COLUMNS = [
    { key: 'nomor_registrasi',    db: 'registration_number',  maxlen: 60,  grp: 'D', label: 'Nomor Registrasi' },
    { key: 'nama_lengkap',        db: 'full_name',            maxlen: 150, grp: 'A', label: 'Nama Lengkap', req: true },
    { key: 'gelar_depan',         db: null,                   maxlen: 45,  grp: 'A', label: 'Gelar Depan' },
    { key: 'gelar_belakang',      db: null,                   maxlen: 45,  grp: 'A', label: 'Gelar Belakang' },
    { key: 'nik',                 db: 'nik',                  maxlen: 16,  grp: 'A', label: 'NIK (16 digit)' },
    { key: 'tempat_lahir',        db: 'place_of_birth',       maxlen: 100, grp: 'A', label: 'Tempat Lahir' },
    { key: 'tanggal_lahir',       db: 'date_of_birth',        maxlen: 10,  grp: 'A', label: 'Tanggal Lahir (YYYY-MM-DD)' },
    { key: 'jenis_kelamin',       db: 'gender',               maxlen: 10,  grp: 'A', label: 'Jenis Kelamin (L/P)' },
    { key: 'agama',               db: 'religion',             maxlen: 30,  grp: 'A', label: 'Agama' },
    { key: 'status_perkawinan',   db: 'marital_status',       maxlen: 30,  grp: 'A', label: 'Status Perkawinan' },
    { key: 'alamat',              db: 'address',              maxlen: 0,   grp: 'A', label: 'Alamat Lengkap' },
    { key: 'nomor_hp',            db: 'phone',                maxlen: 20,  grp: 'A', label: 'Nomor HP/WhatsApp' },
    { key: 'email',               db: 'email',                maxlen: 150, grp: 'A', label: 'Email' },
    { key: 'pendidikan_terakhir', db: 'last_education',       maxlen: 100, grp: 'B', label: 'Pendidikan Terakhir' },
    { key: 'institusi_pendidikan', db: 'education_institution', maxlen: 150, grp: 'B', label: 'Institusi Pendidikan' },
    { key: 'program_studi',       db: 'study_program',        maxlen: 100, grp: 'B', label: 'Program Studi' },
    { key: 'tahun_lulus',         db: 'graduation_year',      maxlen: 4,   grp: 'B', label: 'Tahun Lulus' },
    { key: 'ipk',                 db: 'gpa',                  maxlen: 6,   grp: 'B', label: 'IPK (0.00-4.00)' },
    { key: 'jenis_tenaga',        db: 'health_worker_type',   maxlen: 80,  grp: 'C', label: 'Jenis Tenaga' },
    { key: 'profesi',             db: 'profession',           maxlen: 100, grp: 'C', label: 'Profesi' },
    { key: 'jabatan',             db: 'position',             maxlen: 100, grp: 'C', label: 'Jabatan' },
    { key: 'nomor_str',           db: 'str_number',           maxlen: 60,  grp: 'C', label: 'Nomor STR' },
    { key: 'masa_berlaku_str',    db: 'str_expiry',           maxlen: 10,  grp: 'C', label: 'Masa Berlaku STR (YYYY-MM-DD)' },
    { key: 'pengalaman_kerja',    db: 'work_experience',      maxlen: 0,   grp: 'C', label: 'Pengalaman Kerja' },
    { key: 'riwayat_pelatihan',   db: 'training_history',     maxlen: 0,   grp: 'C', label: 'Riwayat Pelatihan' },
    { key: 'kompetensi_keahlian', db: 'competencies',         maxlen: 0,   grp: 'C', label: 'Kompetensi / Keahlian' },
    { key: 'kode_formasi',        db: 'formation_code',       maxlen: 40,  grp: 'D', label: 'Kode Formasi' },
    { key: 'nama_formasi',        db: 'formation_name',       maxlen: 150, grp: 'D', label: 'Nama Formasi' },
    { key: 'unit_penempatan',     db: 'placement_unit',       maxlen: 150, grp: 'D', label: 'Unit Penempatan' },
    { key: 'informasi_tambahan',  db: 'additional_info',      maxlen: 0,   grp: 'D', label: 'Informasi Tambahan' }
  ];
  const HEADER_KEYS = COLUMNS.map(c => c.key);
  const LIMITS = 1000;          // batas baris per berkas CSV
  const CHECK_BATCH = 200;      // ukuran batch panggilan pemeriksaan server
  const IMPORT_BATCH = 200;     // ukuran batch panggilan impor

  /* ------------------------------ Parser CSV ------------------------------ */
  /* RFC4180: kutip ganda, kutip ber-escape (""), pemisah CRLF/CR/LF, baris
     baru di dalam kutip. Delimiter dideteksi otomatis (, ; atau tab). */
  function sniffDelimiter(text) {
    const sample = String(text || '').split(/\r\n|\r|\n/, 10).join('\n');
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQ = false;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample.charAt(i);
      if (ch === '"') { inQ = !inQ; continue; }
      if (!inQ && counts.hasOwnProperty(ch)) counts[ch]++;
    }
    let best = ',', max = 0;
    Object.keys(counts).forEach(k => { if (counts[k] > max) { max = counts[k]; best = k; } });
    return max === 0 ? ',' : best;
  }

  function parseCsv(rawText) {
    let text = String(rawText || '');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);   // buang BOM
    if (!text.trim()) return { ok: false, error: 'Berkas CSV kosong.' };
    const delim = sniffDelimiter(text);
    const records = [];
    let field = '', record = [], inQ = false, line = 1, started = false;
    const pushField = () => { record.push(field); field = ''; };
    const pushRecord = () => {
      if (!started && record.length === 1 && field === '' && record[0] === '') {
        /* baris kosong di tengah berkas: abaikan */
        record = []; return;
      }
      started = true;
      pushField();
      records.push({ line, cells: record });
      record = [];
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { field += '"'; i++; }
          else inQ = false;
        } else {
          if (ch === '\n') line++;
          field += ch;
        }
        continue;
      }
      if (ch === '"') { inQ = true; started = true; continue; }
      if (ch === delim) { started = true; pushField(); continue; }
      if (ch === '\r') {
        pushRecord();
        line++;
        if (text.charAt(i + 1) === '\n') i++;
        continue;
      }
      if (ch === '\n') { pushRecord(); line++; continue; }
      field += ch;
    }
    if (inQ) return { ok: false, error: 'Format kutip tidak seimbang pada CSV (ada tanda kutip yang belum ditutup).' };
    /* baris terakhir tanpa newline */
    if (field !== '' || record.length > 0) pushRecord();
    if (!records.length) return { ok: false, error: 'Berkas CSV tidak berisi baris data.' };
    return { ok: true, delimiter: delim, records };
  }

  /* ------------------------- Pemetaan header & baris ---------------------- */
  /* Mengembalikan {ok, missing, extra, rows:[{line, data}], emptyCount} */
  function mapRecords(records) {
    const head = records[0].cells.map(h => String(h || '').trim().toLowerCase());
    const expected = HEADER_KEYS;
    const missing = expected.filter(k => head.indexOf(k) === -1);
    const extra = head.filter(h => h !== '' && expected.indexOf(h) === -1);
    if (missing.length || extra.length) {
      return { ok: false, missing, extra };
    }
    const rows = [];
    let emptyCount = 0;
    for (let i = 1; i < records.length; i++) {
      const rec = records[i];
      const data = {};
      let allEmpty = true;
      expected.forEach((k, idx) => {
        const v = rec.cells[idx] === undefined ? '' : String(rec.cells[idx]);
        data[k] = v.trim();
        if (v.trim() !== '') allEmpty = false;
      });
      if (allEmpty) { emptyCount++; continue; }
      rows.push({ line: rec.line, data });
    }
    if (!rows.length) return { ok: false, noData: true, emptyCount };
    return { ok: true, rows, emptyCount };
  }

  /* --------------------- Validasi lokal (cermin backend) ------------------ */
  function normDate(s) {
    s = String(s || '').trim();
    if (!s) return { val: '', err: '' };
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    let y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else {
      m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (!m) return { val: '', err: 'format tidak dikenal; gunakan YYYY-MM-DD (disarankan) atau DD/MM/YYYY' };
      d = +m[1]; mo = +m[2]; y = +m[3];
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) {
      return { val: '', err: 'tanggal tidak valid (periksa hari/bulan/tahun)' };
    }
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return { val: '', err: 'tanggal tidak valid (mis. 31/02)' };
    }
    const p = n => String(n).padStart(2, '0');
    return { val: y + '-' + p(mo) + '-' + p(d), err: '' };
  }

  function normalizeGender(s) {
    s = String(s || '').trim().toLowerCase();
    if (!s) return { val: '', err: '' };
    if (['l', 'laki-laki', 'laki_laki', 'pria', 'm'].indexOf(s) !== -1) return { val: 'L', err: '' };
    if (['p', 'perempuan', 'wanita', 'f'].indexOf(s) !== -1) return { val: 'P', err: '' };
    return { val: '', err: 'harus L (Laki-laki) atau P (Perempuan)' };
  }

  /* Validasi satu baris; mengembalikan daftar pesan galat (bahasa Indonesia). */
  function validateRowLocal(data) {
    const errs = [];
    const get = k => String(data[k] === undefined || data[k] === null ? '' : data[k]).trim();
    if (!get('nama_lengkap')) errs.push('Nama lengkap belum diisi.');
    const nik = get('nik').replace(/[\s\-]/g, '');
    if (nik && !/^\d{16}$/.test(nik)) errs.push('NIK tidak valid (harus tepat 16 digit angka).');
    const gd = normDate(get('tanggal_lahir'));
    if (gd.err) errs.push('Tanggal lahir ' + gd.err + '.');
    const g = normalizeGender(get('jenis_kelamin'));
    if (g.err) errs.push('Jenis kelamin ' + g.err + '.');
    const hp = get('nomor_hp').replace(/[\s\-\(\)\.]/g, '');
    if (hp && !/^\+?\d{8,16}$/.test(hp)) errs.push('Nomor HP tidak valid (8-16 digit, boleh diawali +).');
    const em = get('email');
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) errs.push('Email tidak valid.');
    const yr = get('tahun_lulus').replace(/\s/g, '');
    if (yr && (!/^\d{4}$/.test(yr) || +yr < 1960 || +yr > 2100)) errs.push('Tahun lulus harus angka 1960-2100 (4 digit).');
    const ipkRaw = get('ipk');
    if (ipkRaw) {
      const ipk = ipkRaw.replace(',', '.');
      if (!(parseFloat(ipk) >= 0 && parseFloat(ipk) <= 4) || isNaN(parseFloat(ipk))) errs.push('IPK harus angka antara 0 dan 4.');
    }
    const se = normDate(get('masa_berlaku_str'));
    if (se.err) errs.push('Masa berlaku STR ' + se.err + '.');
    COLUMNS.forEach(c => {
      if (c.maxlen > 0 && get(c.key).length > c.maxlen) {
        errs.push('Kolom "' + c.key + '" terlalu panjang (maksimal ' + c.maxlen + ' karakter).');
      }
    });
    if (get('gelar_depan').length + get('gelar_belakang').length > 100) {
      errs.push('Gabungan gelar depan + gelar belakang terlalu panjang (maksimal 100 karakter).');
    }
    return errs;
  }

  /* ------------------- Penanda duplikat di dalam berkas -------------------- */
  /* Kunci: NIK > nomor registrasi > nama+tanggal lahir. Baris pertama yang
     VALID menjadi pemilik kunci; bila pemilik tidak valid, baris berikutnya
     yang valid mengambil alih (agar tidak ada data valid yang terbuang). */
  function keysOf(data) {
    const out = [];
    const get = k => String(data[k] === undefined ? '' : data[k]).trim();
    const nik = get('nik').replace(/[\s\-]/g, '');
    if (/^\d{16}$/.test(nik)) out.push('n:' + nik);
    const reg = get('nomor_registrasi');
    if (reg) out.push('r:' + reg);
    const dob = normDate(get('tanggal_lahir')).val;
    if (get('nama_lengkap') && dob) out.push('d:' + get('nama_lengkap').toLowerCase() + '|' + dob);
    return out;
  }

  function markInFileDuplicates(rows) {
    const owner = {};   // key -> index baris pemilik
    rows.forEach((r, idx) => {
      const errs = validateRowLocal(r.data);
      r.localErrors = errs;
      r.inFileDupOf = null;
      if (errs.length) return;                 // baris tidak valid: tidak meng klaim
      const ks = keysOf(r.data);
      const taken = ks.find(k => owner.hasOwnProperty(k) && owner[k] !== idx);
      if (taken !== undefined) {
        const ownerRow = rows[owner[taken]];
        r.inFileDupOf = ownerRow || null;
        r.inFileDupLine = ownerRow ? ownerRow.line : null;
        return;
      }
      ks.forEach(k => { owner[k] = idx; });
    });
    return rows;
  }

  /* ------------------------- Pembangun berkas CSV -------------------------- */
  /* Aman formula injection: sel yang diawali = + - @ atau tab diberi awalan
     kutip satu agar tidak dieksekusi oleh Excel/Sheets. */
  function csvSafe(v) {
    const s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
    return s;
  }
  function csvEscape(v) {
    const s = csvSafe(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function buildCsv(headerLabels, rowsOfValues) {
    const head = headerLabels.map(csvEscape).join(',');
    const body = rowsOfValues.map(r => r.map(csvEscape).join(',')).join('\r\n');
    return '\uFEFF' + head + (body ? '\r\n' + body + '\r\n' : '\r\n');
  }
  function buildTemplateCsv() {
    return buildCsv(HEADER_KEYS, []);
  }
  function stamp() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  /* Laporan hasil impor: baris CSV + status + alasan */
  function buildImportReportCsv(finalRows) {
    const labels = ['Baris CSV', 'Status', 'Nama', 'NIK', 'Nomor Registrasi', 'Keterangan'];
    const body = finalRows.map(r => [
      r.line,
      r.statusLabel || r.status,
      r.name || '',
      r.nik || '',
      r.registration_number || '',
      (r.notes || []).join(' | ')
    ]);
    return buildCsv(labels, body);
  }
  function buildFailedCsv(failedRows) {
    const labels = ['Baris CSV', 'Nama', 'NIK', 'Nomor Registrasi', 'Alasan Gagal'];
    const body = failedRows.map(r => [
      r.line, r.name || '', r.nik || '', r.registration_number || '',
      (r.notes || []).join(' | ')
    ]);
    return buildCsv(labels, body);
  }
  function buildPhotoReportCsv(resultRows) {
    const LABELS = { paired: 'Terpasang', failed: 'Gagal', conflict: 'Konflik', unmatched: 'Tidak Cocok', rejected: 'Ditolak' };
    const labels = ['Berkas Foto', 'Nomor Registrasi', 'Status', 'Profil', 'Keterangan'];
    const body = resultRows.map(r => [r.file, r.reg, LABELS[r.status] || r.statusLabel || r.status, r.profile || '', r.note || '']);
    return buildCsv(labels, body);
  }

  /* Ekspos */
  const API = {
    COLUMNS, HEADER_KEYS, LIMITS, CHECK_BATCH, IMPORT_BATCH,
    sniffDelimiter, parseCsv, mapRecords,
    normDate, normalizeGender, validateRowLocal, keysOf, markInFileDuplicates,
    csvSafe, csvEscape, buildCsv, buildTemplateCsv, stamp,
    buildImportReportCsv, buildFailedCsv, buildPhotoReportCsv
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.TS_IMPORT = API;
})(typeof window !== 'undefined' ? window : globalThis);
